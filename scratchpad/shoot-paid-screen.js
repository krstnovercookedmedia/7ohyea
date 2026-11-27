// The three confirmation screens, rendered WITHOUT Square.
//
//   npm run build && npx next start -p 3402 &
//   PORT=3402 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium node scratchpad/shoot-paid-screen.js
//
// 🔴 WHY THIS EXISTS. Square's domains are refused at this sandbox's egress
// proxy, so no card can be tokenized here and the paid screen has never been
// seen by anybody — every live test so far has declined. But that screen is
// driven by the SAVED ORDER (`7oh_last_order`), not by Square: `/cart?order=`
// reads it back so payment instructions survive leaving and returning. So the
// three states can be rendered directly, which is the only check available
// until a real success goes through on a preview deploy.
//
// ⚠️ What this proves and does NOT prove: that each state renders the right
// copy and hides the right panels. It says nothing about whether a charge
// succeeds — only a tokenize against real Square can.
//
// ⚠️ Traps already paid for by shoot-checkout.js, repeated here because each
// reads as the checkout being broken rather than the script being wrong:
// the age-gate key is `7oh_age` (not `_ok`), the cart key is `7oh-cart` with a
// hyphen, and the welcome popup must be snoozed or it swallows a click.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3402;
const OUT = process.env.OUT || '/tmp/claude-0/-home-user-7ohyea/ad92275f-665d-51ce-a609-29c96390221a/scratchpad';

const base = {
  orderNumber: 'ORD-TESTPAID',
  email: 'someone@example.com',
  name: 'Test Person',
  total: 21.65,
  method: 'card',
  items: [{ id: 'berry-cherry-15', qty: 1, pack: 10 }],
};

const CASES = [
  { key: 'paid',     order: { ...base, paid: true } },
  { key: 'declined', order: { ...base, payError: 'Your card was declined. Please check the details or try a different card.' } },
  { key: 'unpaid',   order: { ...base } },
];

// What each state must and must not say. The panels are the half that matters:
// a paid order shown a way to pay invites a second payment.
const EXPECT = {
  paid:     { has: ['Payment received'],  hasNot: ['Pay by credit card', 'Complete your payment below', 'declined'] },
  declined: { has: ['Payment needed', 'declined', 'no need to order again', 'Pay by credit card'], hasNot: ['Payment received'] },
  unpaid:   { has: ['Order confirmed', 'Pay by credit card'], hasNot: ['Payment received', 'Payment needed', 'declined'] },
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  let failures = 0;

  for (const width of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('7oh_age', '1');
        localStorage.setItem('7oh_welcome_snooze', String(Date.now() + 864e5));
      } catch {}
    });

    for (const c of CASES) {
      const page = await ctx.newPage();
      await page.addInitScript(o => {
        try { localStorage.setItem('7oh_last_order', JSON.stringify(o)); } catch {}
      }, c.order);

      await page.goto(`http://localhost:${PORT}/cart?order=${base.orderNumber}`, { waitUntil: 'domcontentloaded' });
      // The screen is client-rendered from localStorage; wait for the heading
      // rather than a fixed delay, which is the /api/products trap one page over.
      await page.waitForSelector('h1', { timeout: 15000 });
      await page.waitForTimeout(400);

      const text = await page.evaluate(() => document.body.innerText);
      const e = EXPECT[c.key];
      for (const s of e.has) {
        if (!text.includes(s)) { console.log(`✗ ${width} ${c.key}: MISSING ${JSON.stringify(s)}`); failures++; }
      }
      for (const s of e.hasNot) {
        if (text.includes(s)) { console.log(`✗ ${width} ${c.key}: SHOULD NOT CONTAIN ${JSON.stringify(s)}`); failures++; }
      }

      const h1 = await page.locator('h1').first().innerText();
      console.log(`  ${width} ${c.key.padEnd(9)} h1="${h1}"`);
      await page.screenshot({ path: `${OUT}/paid-${c.key}-${width}.png`, fullPage: false });
      await page.close();
    }
    await ctx.close();
  }

  await browser.close();
  console.log(failures ? `\nFAILED: ${failures}` : '\nPASSED');
  process.exit(failures ? 1 : 0);
})();
