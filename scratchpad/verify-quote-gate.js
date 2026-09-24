// Can a customer commit to the $25 flat rate while a real quote is in flight?
//
// The fourth cause of a $25 order. The effect debounces 900ms before it even
// asks, and ClickShip then polls for up to ~12s — and for that whole window the
// summary showed $25 with an enabled Place order button. `validateShipping`
// returns at its first line when the claim already equals FLAT_RATE_FALLBACK,
// so the order landed with NOTHING in error_log.
//
// 🔴 The trap: `/api/shipping-rates` is stubbed with a DELAY here on purpose.
// Answered instantly the window does not exist and the check passes vacuously —
// which is the one thing that cannot be allowed, since the window is the bug.
//
//   PORT=3124 PW_CHROMIUM_PATH=… node scratchpad/verify-quote-gate.js
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3124;
const QUOTE_MS = Number(process.env.QUOTE_MS || 4000);

const RATES = { rates: [
  { provider: 'shippo', id: 'r1', carrier: 'Canada Post', service: 'Xpresspost', amount: 18.85, days: 3 },
  { provider: 'clickship', id: 'r2', carrier: 'UPS', service: 'Standard', amount: 15.35, days: 2 },
] };

let bad = 0;
const check = (ok, label, detail) => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) bad++;
  return ok;
};

async function run(width, { empty = false } = {}) {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width, height: 900 }, isMobile: width < 700, hasTouch: width < 700 });
  await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });

  let quoteCalls = 0;
  await page.route('**/api/shipping-rates', async r => {
    quoteCalls++;
    await new Promise(res => setTimeout(res, QUOTE_MS));
    await r.fulfill({ json: empty ? { rates: [] } : RATES });
  });
  // The order must never actually be placed by this script.
  let ordered = false;
  await page.route('**/api/orders', async r => { ordered = true; await r.fulfill({ json: { error: 'blocked by the check' }, status: 400 }); });

  console.log(`\n${'='.repeat(58)}\n  ${width}px${empty ? '  (carriers quote NOTHING)' : ''}\n${'='.repeat(58)}`);

  await page.goto(`http://localhost:${PORT}/product/orange-50`, { waitUntil: 'domcontentloaded' });
  await page.locator('.buy-row button.btn-primary').first().click();
  await page.waitForTimeout(600);
  await page.goto(`http://localhost:${PORT}/cart`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await page.locator('button:visible', { hasText: /Continue to checkout/ }).first().click();
  await page.waitForTimeout(500);

  const fill = async (label, value) => {
    const f = page.locator(`input`).filter({ hasNot: page.locator('[type=radio]') });
    await page.getByLabel(label, { exact: false }).first().fill(value).catch(async () => {
      await f.first().fill(value);
    });
  };
  await fill('Full name', 'Alex Featherstone');
  await fill('Email', 'alex@example.com');
  await fill('Phone', '2505550134');
  await fill('Street address', '123 Main St');
  await fill('City', 'Nanaimo');
  // Last: completing the postal code is what makes the address quotable, so the
  // window opens here.
  await fill('Postal', 'V9T 5V3');

  const btn = page.locator('button', { hasText: /Place order|Checking shipping/ }).first();
  await page.waitForTimeout(250);

  const midLabel = (await btn.textContent().catch(() => '')) || '';
  const midDisabled = await btn.isDisabled().catch(() => null);
  const midShipping = await page.locator('text=/Shipping/').first().textContent().catch(() => '');
  console.log(`     during the quote: button=${JSON.stringify(midLabel.trim())} disabled=${midDisabled}  (${midShipping.trim()})`);

  check(midDisabled === true, 'Place order is held while the quote is in flight');
  check(/checking shipping/i.test(midLabel), 'and the button says why', midLabel.trim());

  // Pressing it anyway must do nothing.
  await btn.click({ force: true, timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(300);
  check(!ordered, 'a forced click places no order');

  // …and it must LIFT.
  await page.waitForTimeout(QUOTE_MS + 1500);
  const endLabel = ((await btn.textContent().catch(() => '')) || '').trim();
  const endDisabled = await btn.isDisabled().catch(() => null);
  const summary = (await page.locator('.cart-summary-card').first().innerText().catch(() => '')) || '';
  console.log(`     after:  button=${JSON.stringify(endLabel)} disabled=${endDisabled}  quoteCalls=${quoteCalls}`);
  console.log(`     summary shipping line: ${JSON.stringify((summary.split('\n').find(l => /Shipping/.test(l)) || '').trim())}`);

  check(endDisabled === false, 'the gate lifts once the quote lands', `disabled=${endDisabled}`);
  check(/place order/i.test(endLabel), 'and the button reads Place order again');
  if (empty) {
    // 🔴 The property that stops this fix turning a $25 order into no order.
    check(/25/.test(summary), 'an address no carrier prices still checks out at the flat rate');
  } else {
    check(/15\.35|18\.85/.test(summary), 'a real carrier price is what gets charged');
  }
  check(quoteCalls > 0, 'the quote was actually asked for', `${quoteCalls} call(s)`);

  await b.close();
}

(async () => {
  await run(390);
  await run(1280);
  await run(390, { empty: true });
  console.log(bad ? `\n✗ ${bad} problem(s)` : '\n✓ the flat rate can no longer be committed to while a quote is running');
  process.exit(bad ? 1 : 0);
})();
