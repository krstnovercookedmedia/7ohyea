// Drives the real checkout form and reads the REQUEST BODY that leaves the
// browser — the only thing that proves an unticked box sends `false`.
//
// 🔴 It asserts the default state FIRST, before touching anything. CASL needs
// express consent and a pre-ticked box is not consent, so "it was unticked when
// the page loaded" is the assertion that matters most here.
//
// ⚠️ Four traps, three of which this codebase already records:
//   · the age-gate key is `7oh_age`, not `7oh_age_ok`, and the cart's zustand
//     key is `7oh-cart` with a HYPHEN — seed either wrong and the page renders
//     an empty cart with no checkout button at all;
//   · there are TWO "Continue to checkout"/"Place order" buttons (summary card
//     + sticky mobile footer) and one is display:none at each width, so
//     `.first()` picks a hidden element at phone width. Use `:visible`;
//   · `quotePending` holds Place order while a carrier quote is in flight and
//     the cart debounces 900ms before it even asks, so an immediate click is
//     refused — which reads as a broken button rather than an impatient test;
//   · 🔴 the field names are the AUTOCOMPLETE TOKENS (`tel`, `street-address`,
//     `postal-code`), not the form-state keys. An earlier version guarded each
//     fill with `if (count())`, so the wrong names were silently skipped and
//     the form then failed validation — which reads exactly like the CHECKOUT
//     being broken. Fills now throw on a selector that matches nothing.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;

const FIELDS = [
  ['input[name="name"]', 'Test Buyer'],
  ['input[name="email"]', 'buyer@example.com'],
  ['input[name="tel"]', '2505550134'],
  ['input[name="street-address"]', '3206 Arrowsmith Rd'],
  ['input[name="city"]', 'Nanaimo'],
  ['input[name="postal-code"]', 'V9T 5V3'],
];

const SEED = () => {
  localStorage.setItem('7oh_age', '1');
  localStorage.setItem('7oh-cart', JSON.stringify({
    state: { items: [{ id: 'cherry-30', qty: 1, pack: 1 }] }, version: 0,
  }));
};

async function openCheckout(b, viewport) {
  const page = await b.newPage({ viewport });
  await page.addInitScript(SEED);
  const seen = { posted: null };
  await page.route('**/api/orders', async r => {
    seen.posted = JSON.parse(r.request().postData() || '{}');
    await r.fulfill({ json: { ok: true, orderNumber: 'ORD-TEST', id: 'x' } });
  });
  // Keep the carrier quote out of it; this check is about one checkbox.
  await page.route('**/api/shipping-rates', r => r.fulfill({ json: { rates: [] } }));
  await page.goto(`http://localhost:${PORT}/cart`, { waitUntil: 'domcontentloaded' });
  await page.locator('button:visible', { hasText: /Continue to checkout/i }).first().click();
  await page.locator('input[name="subscribe"]').waitFor({ timeout: 15000 });
  return { page, seen };
}

async function placeOrder(page) {
  for (const [sel, val] of FIELDS) {
    await page.locator(sel).first().fill(val, { timeout: 5000 });
  }
  const btn = page.locator('button:visible', { hasText: /Place order/i }).first();
  await btn.waitFor({ timeout: 15000 });
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')]
      .find(x => /place order/i.test(x.textContent || '') && x.offsetParent !== null);
    return b && !b.disabled && !/checking shipping/i.test(b.textContent || '');
  }, { timeout: 25000 }).catch(() => {});
  await btn.click();
  await page.waitForTimeout(3000);
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const fail = [];
  const check = (ok, msg) => { console.log(`${ok ? '✅' : '❌'} ${msg}`); if (!ok) fail.push(msg); };

  for (const vp of [{ width: 1280, height: 1000 }, { width: 390, height: 844 }]) {
    const tag = vp.width === 390 ? 'phone' : 'desktop';
    const { page, seen } = await openCheckout(b, vp);
    const box = page.locator('input[name="subscribe"]');

    // ── the assertion that matters most ───────────────────────────────────
    check(!(await box.isChecked()), `${tag}: the box is UNTICKED on load`);

    const label = await box.evaluate(el => el.closest('label')?.innerText || '');
    check(/unsubscribe/i.test(label), `${tag}: the line states how to opt out`);
    check(!/%\s*off|use code|first order/i.test(label), `${tag}: promises no discount`);

    const boxBox = await box.boundingBox();
    const lab = await box.evaluate(el => {
      const r = el.closest('label').getBoundingClientRect();
      return { w: r.width, h: r.height, right: r.right, vw: document.documentElement.clientWidth };
    });
    check(lab.h >= 40, `${tag}: the tappable row is ${Math.round(lab.h)}px tall (want >= 40)`);
    check(lab.w > boxBox.width * 3, `${tag}: the label is the target, not just the box`);
    check(lab.right - lab.vw <= 1, `${tag}: no horizontal overflow`);

    await box.click();
    check(await box.isChecked(), `${tag}: clicking the box ticks it`);

    await placeOrder(page);
    if (!seen.posted) {
      console.log(`   ↳ ${tag} no POST; alerts: ${JSON.stringify(await page.locator('[role="alert"]').allInnerTexts())}`);
    }
    check(seen.posted !== null, `${tag}: the order POST fired`);
    if (seen.posted) {
      check(seen.posted.subscribe === true,
        `${tag}: ticked sends subscribe:true (got ${JSON.stringify(seen.posted.subscribe)})`);
    }
    await page.close();
  }

  // ── and the untouched box sends false ───────────────────────────────────
  const { page, seen } = await openCheckout(b, { width: 390, height: 844 });
  await placeOrder(page);
  if (!seen.posted) {
    console.log(`   ↳ untouched no POST; alerts: ${JSON.stringify(await page.locator('[role="alert"]').allInnerTexts())}`);
  }
  check(seen.posted !== null, 'untouched: the order POST fired');
  if (seen.posted) {
    check(seen.posted.subscribe === false,
      `🔴 an UNTOUCHED box sends subscribe:false (got ${JSON.stringify(seen.posted.subscribe)})`);
  }

  await b.close();
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall good');
  process.exit(fail.length ? 1 : 0);
})();
