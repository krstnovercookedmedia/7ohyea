/**
 * Does the e-Transfer pay panel show the PASSWORD in BOTH modes, and name the
 * payee when the account is on autodeposit?
 *
 *   PORT=3211 node scratchpad/verify-etransfer-payee.js
 *
 * 🔴 WHY A BROWSER CHECK. The static guards read source and can only say that
 * a gate does not mention `autodeposit`. What a customer is actually shown
 * depends on a value that arrives over the network AFTER mount — so the one
 * honest check is to serve each mode and read the rendered panel. The whole
 * defect being prevented is "one toggle silently removed the password", which
 * is invisible in source once the gate is gone.
 *
 * ⚠️ `/api/payment-info` is STUBBED per mode. Unstubbed, the sandbox has no
 * Supabase, the route falls back to the compiled defaults, and the run can
 * only ever exercise one mode — which is the mode that happens to be correct.
 *
 * ⚠️ Traps carried over from verify-etransfer-badge.js, each of which reads as
 * the feature being broken rather than the script being wrong:
 *  - the age-gate key is `7oh_age`, NOT `7oh_age_ok`.
 *  - the cart's zustand key is `7oh-cart`, with a HYPHEN.
 *  - CopyField labels are uppercased by CSS, so the DOM text is "Send to".
 */
const { chromium } = require('@playwright/test');

const PORT = process.env.PORT || 3211;
const BASE = `http://localhost:${PORT}`;
const EXE = process.env.PW_CHROMIUM_PATH || undefined;

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { c ? pass++ : fail++; console.log(`${c ? '  ok  ' : 'FAIL  '}${m}${extra ? ` — ${extra}` : ''}`); };

const PAYEE = '1610968 B.C. LTD.';

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });

  for (const width of [390, 1280]) {
    for (const autodeposit of [true, false]) {
      const ctx = await browser.newContext({ viewport: { width, height: 1000 } });
      const page = await ctx.newPage();

      await page.route('**/api/payment-info', r => r.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ autodeposit, question: 'password', answer: 'embers' }),
      }));
      await page.route('**/api/shipping-rates', r => r.fulfill({
        status: 200, contentType: 'application/json', body: JSON.stringify({ rates: [] }),
      }));
      await page.addInitScript(() => {
        localStorage.setItem('7oh_age', '1');
        localStorage.setItem('7oh-cart', JSON.stringify({
          state: { items: [{ id: 'berry-cherry-15', qty: 1, pack: 1 }], buyNow: null }, version: 0,
        }));
      });

      console.log(`\n── ${width}px · autodeposit ${autodeposit ? 'ON' : 'OFF'} ──`);
      await page.goto(`${BASE}/cart?preview=pay`, { waitUntil: 'domcontentloaded' });
      // The fields are gated on `payReady`, which settles in a `finally`, so a
      // fixed wait here measures the panel BEFORE the values land and reports
      // a working screen as broken.
      await page.waitForFunction(
        () => /Security question/i.test(document.body.innerText),
        { timeout: 8000 },
      ).catch(() => {});

      const text = await page.evaluate(() => document.body.innerText);

      // 1 — THE INVARIANT. Both values on screen, in both modes.
      ok(/Security question/i.test(text), 'the security question label is rendered');
      ok(/\bpassword\b/.test(text), 'the question VALUE is rendered');
      ok(/\bembers\b/.test(text), 'the answer VALUE is rendered');

      // 2 — the lead sentence follows the mode, and only the mode.
      if (autodeposit) {
        ok(text.includes(PAYEE), 'the payee is named', PAYEE);
        ok(/should auto-deposit/i.test(text), 'it says the transfer should auto-deposit');
        ok(!/Autodeposit is now OFF/i.test(text), 'it does NOT also claim autodeposit is off');
      } else {
        ok(/Autodeposit is now OFF/i.test(text), 'it says autodeposit is off');
        ok(!text.includes(PAYEE), 'the payee is not named in the off mode');
      }
      // 🔴 Never, in either mode: the sentence this module exists to delete.
      ok(!/no security question/i.test(text), 'it never says no security question is needed');
      ok(/cannot accept the transfer otherwise/i.test(text), 'the consequence clause survives');

      // 3 — the red box names the CONTACT NAME field (Kyle, 2026-12-16).
      ok(/IN THE CONTACT NAME/i.test(text), 'the red box names the contact name field');
      ok(!/7OHYEA IN THE NAME OR/i.test(text), 'the old ambiguous "IN THE NAME" wording is gone');

      await ctx.close();
    }
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
