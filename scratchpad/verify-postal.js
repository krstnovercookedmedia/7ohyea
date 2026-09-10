// The three-character postal code, at checkout, in a real browser.
//
// Client, 2026-09-10: on Wix "sometimes people will use autofill at checkout
// and it will only fill in the first 3 digits of a postal code and wix will
// allow the order to go through". Three characters is the forward sortation
// area, so the parcel cannot be labelled — and nothing downstream refuses it,
// because validateShipping() falls back to the flat rate for any address it
// cannot quote. This drives the cart to the checkout step and presses the
// button with each shape.
//
//   npm run build && npx next start -p 3191 &
//   PW_CHROMIUM_PATH=... PORT=3191 node scratchpad/verify-postal.js
const { chromium } = require('playwright');

const PORT = process.env.PORT || '3191';
const CART = { state: { items: [{ id: 'berry-cherry-15', qty: 1, pack: 1 }] }, version: 0 };
const CASES = [
  ['V9T',      'blocked', 'the reported autofill case'],
  ['v9t',      'blocked', 'lowercase, same thing'],
  ['V9T 5V',   'blocked', 'half-typed — six characters, so a length check passes it'],
  ['90210',    'blocked', 'a US ZIP'],
  ['',         'blocked', 'empty'],
  ['V9T 5V3',  'allowed', 'complete'],
  ['v9t5v3',   'allowed', 'complete, as autofill writes it'],
];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  let bad = 0;

  for (const [width, height, label] of [[1280, 900, 'desktop'], [390, 844, 'mobile']]) {
    console.log(`\n===== ${label} ${width}x${height}`);
    for (const [postal, expect, why] of CASES) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.addInitScript(([c]) => {
        localStorage.setItem('7oh_age', '1');
        localStorage.setItem('7oh-cart', c);
      }, [JSON.stringify(CART)]);

      // Never let a real order attempt leave: this asserts what the CLIENT
      // does, and the server gate is covered by curl against /api/orders.
      let posted = false;
      await page.route('**/api/orders', r => {
        posted = true;
        return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"stubbed"}' });
      });

      await page.goto(`http://127.0.0.1:${PORT}/cart?checkout=1`, { waitUntil: 'domcontentloaded' });
      await page.getByText('Shipping information').waitFor({ timeout: 20000 });

      await page.fill('input[name="name"]', 'Test Person');
      await page.fill('input[name="email"]', 'test@example.com');
      await page.fill('input[name="tel"]', '2505550134');
      await page.fill('input[name="street-address"]', '123 Main Street');
      await page.fill('input[name="city"]', 'Nanaimo');
      if (postal) await page.fill('input[name="postal-code"]', postal);

      await page.getByRole('button', { name: /place order/i }).first().click();
      await page.waitForTimeout(800);

      // Read through `aria-describedby` rather than scraping the label: that
      // is the wiring a screen reader follows, so this proves the message is
      // announced and not merely painted somewhere near the box.
      const shown = await page.evaluate(() => {
        const id = document.querySelector('input[name="postal-code"]')?.getAttribute('aria-describedby');
        return (id && document.getElementById(id)?.textContent) || '';
      });

      const blocked = !posted;
      const ok = (expect === 'blocked') === blocked;
      if (!ok) bad++;
      console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${JSON.stringify(postal).padEnd(10)} `
        + `${blocked ? 'blocked' : 'SUBMITTED'}  ${why}`
        + (shown && blocked ? `\n          message: "${shown}"` : ''));
      await page.close();
    }
  }

  console.log(`\n${bad} unexpected result${bad === 1 ? '' : 's'}`);
  await browser.close();
  process.exitCode = bad ? 1 : 0;
})();
