// Screenshot the checkout as it stands today, at phone and desktop width.
//
//   npm run build && npx next start -p 3401 &
//   PORT=3401 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium node scratchpad/shoot-checkout.js
//
// ⚠️ Traps this repo has already paid for, all of which read as the checkout
// being broken rather than as the script being wrong:
//  1. the age-gate key is `7oh_age`, NOT `7oh_age_ok` — seed the wrong one and
//     the overlay intercepts every click.
//  2. the cart's zustand key is `7oh-cart`, with a hyphen.
//  3. the welcome popup must be snoozed or it swallows a click.
//  4. there are TWO "Continue to checkout" buttons and one is display:none at
//     each width — an index locator picks the hidden one.
//  5. /api/products waits out its timeout here (~7s), so wait for real rows
//     rather than a fixed delay.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3401;
const OUT = process.env.OUT || '/tmp/claude-0/-home-user-7ohyea/ad92275f-665d-51ce-a609-29c96390221a/scratchpad';

const SEED = {
  state: { items: [{ id: 'berry-cherry-15', qty: 1, pack: 10 }], buyNow: null },
  version: 0,
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || '/opt/pw-browsers/chromium' });

  for (const [label, width, height] of [['phone', 390, 900], ['desktop', 1440, 1100]]) {
    const page = await b.newPage({ viewport: { width, height } });
    await page.addInitScript(([cart]) => {
      try {
        localStorage.setItem('7oh_age', '1');
        localStorage.setItem('7oh-cart', cart);
        localStorage.setItem('7oh_welcome_snooze', String(Date.now()));
        localStorage.setItem('7oh_welcome_shown', '1');
      } catch { /* private mode */ }
    }, [JSON.stringify(SEED)]);

    await page.goto(`http://127.0.0.1:${PORT}/cart`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/checkout-1-cart-${label}.png`, fullPage: true });
    console.log(`${label}: cart captured`);

    // Step 2 — the address + payment form.
    const cont = page.locator('button:visible', { hasText: /Continue to checkout/i }).first();
    if (await cont.count()) {
      await cont.click();
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}/checkout-2-details-${label}.png`, fullPage: true });
      console.log(`${label}: checkout step captured`);

    } else {
      console.log(`${label}: ⚠️ no visible "Continue to checkout" — cart may be empty`);
    }

    await page.close();
  }

  await b.close();
})();
