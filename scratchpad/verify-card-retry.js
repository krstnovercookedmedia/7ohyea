// A refused card keeps the customer on checkout, and a retry reuses the order.
//
//   npm run build && npx next start -p 3403 &
//   PORT=3403 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium node scratchpad/verify-card-retry.js
//
// 🔴 WHY A BROWSER. This is a flow change on the money path, and the two things
// that can go wrong are invisible to a static test: whether the screen actually
// stays put, and whether a retry places a SECOND order. Both are only visible
// in the requests that leave the page, so this counts them.
//
// 🔴 Square cannot be reached from this sandbox, so `/api/square/pay` is
// STUBBED — declining first, then succeeding. That is the whole point: it
// drives the exact sequence a customer hits (refused, fix, retry) which no
// amount of real-Square testing can stage on demand.
//
// ⚠️ Traps already paid for: the age-gate key is `7oh_age` (not `_ok`), the
// cart key is `7oh-cart` with a hyphen, the welcome popup must be snoozed, and
// there are TWO "Continue to checkout" buttons with one hidden per width.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3403;

const CART = { state: { items: [{ id: 'berry-cherry-15', qty: 1, pack: 10 }], buyNow: null }, version: 0 };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(c => {
    try {
      localStorage.setItem('7oh_age', '1');
      localStorage.setItem('7oh_welcome_snooze', String(Date.now() + 864e5));
      localStorage.setItem('7oh-cart', JSON.stringify(c));
    } catch {}
  }, CART);

  const page = await ctx.newPage();
  let orderPosts = 0;
  let payPosts = 0;
  let declineNext = true;

  await page.route('**/api/orders', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    orderPosts++;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ order: { order_number: 'ORD-RETRYTEST' } }),
    });
  });

  // ⚠️ `declined: true` is what the route sends for a customer-fixable
  // refusal. Without it the page must NOT hold them, so this flag is the
  // thing under test, not decoration.
  await page.route('**/api/square/pay', async route => {
    payPosts++;
    if (declineNext) {
      return route.fulfill({
        status: 402,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Your card was declined. Please check the details or try a different card.', declined: true }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, paymentId: 'pay_1' }) });
  });

  // Square's SDK is unreachable here, so stand in for it: the page only needs
  // `payments().card()` to attach something and tokenize to a string.
  await page.route('**/square.js', route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: `window.Square = { payments: () => ({ card: async () => ({
      attach: async el => { el.innerHTML = '<div data-stub-card>stub card</div>'; },
      tokenize: async () => ({ status: 'OK', token: 'cnon:stub' }),
      destroy: async () => {},
    }) }) };`,
  }));

  const fails = [];
  const check = (ok, label) => { console.log(`${ok ? '  ✓' : '  ✗'} ${label}`); if (!ok) fails.push(label); };

  await page.goto(`http://localhost:${PORT}/cart`, { waitUntil: 'domcontentloaded' });
  await page.locator('button:visible', { hasText: 'Continue to checkout' }).first().click();

  for (const [name, value] of [
    ['name', 'Test Person'], ['email', 'test@example.com'], ['tel', '2505550134'],
    ['street-address', '123 Main St'], ['address-level2', 'Nanaimo'], ['postal-code', 'V9T 5V3'],
  ]) {
    await page.fill(`[autocomplete="${name}"]`, value);
  }

  await page.locator('text=Credit / Debit card').first().click().catch(() => {});
  await page.waitForSelector('[data-stub-card]', { timeout: 15000 });
  // the quote debounce (900ms) plus the quote itself must settle or the button refuses
  await page.waitForTimeout(3000);

  const place = page.locator('button:visible', { hasText: /Place order/i }).first();
  await place.click();
  await page.waitForTimeout(2500);

  // ── 1. declined: stays on checkout ────────────────────────────────────────
  let body = await page.evaluate(() => document.body.innerText);
  check(!body.includes('Order confirmed'), 'declined: does NOT reach "Order confirmed"');
  check(!body.includes('Payment received'), 'declined: does NOT say "Payment received"');
  check(body.includes('declined'), 'declined: the reason is on screen');
  check(await page.locator('[data-stub-card]').count() > 0, 'declined: the card form is still there to fix');
  check(body.includes('Pay another way instead'), 'declined: offers a way out');
  check(orderPosts === 1, `declined: one order placed (got ${orderPosts})`);
  check(payPosts === 1, `declined: one charge attempted (got ${payPosts})`);

  // ── 2. retry succeeds: SAME order, then the paid screen ───────────────────
  //
  // ⚠️ Guarded rather than clicked blind. Against the OLD behaviour the page
  // has already moved to the confirmation screen, so Place order is gone and
  // an unguarded click dies with a 30s timeout — which reports as the script
  // being broken rather than as the regression it is. Verified against
  // `if (false)` in place of the hold.
  declineNext = false;
  const retry = page.locator('button:visible', { hasText: /Place order/i }).first();
  if (await retry.count() === 0) {
    check(false, 'retry: Place order is still on screen to press (the screen moved on)');
  } else {
    await retry.click();
    await page.waitForTimeout(2500);
  }

  body = await page.evaluate(() => document.body.innerText);
  check(orderPosts === 1, `retry: still ONE order, not a duplicate (got ${orderPosts})`);
  check(payPosts === 2, `retry: a second charge was attempted (got ${payPosts})`);
  check(body.includes('Payment received'), 'retry: reaches "Payment received"');
  check(!body.includes('Pay by credit card'), 'retry: paid order is shown no way to pay');

  await browser.close();
  console.log(fails.length ? `\nFAILED (${fails.length})` : '\nPASSED');
  process.exit(fails.length ? 1 : 0);
})();
