/**
 * The e-Transfer security question is editable in /admin → Emails. Does the
 * storefront actually SHOW what was stored — and behave safely when it can't?
 *
 *   PORT=3210 node scratchpad/verify-payment-settings.js
 *
 * 🔑 **Every case here is invisible to a static test**, which is the whole
 * reason the file exists. The guards in `etransferAdmin.test.ts` read source;
 * these four are timing and failure behaviour, and three of them are about what
 * happens when `/api/payment-info` does NOT answer cleanly.
 *
 * 🔴 **The stub is DELAYED on purpose.** Answered instantly, the `ready` gate
 * never has a window to be wrong and case 2 passes vacuously — which is the one
 * thing this check cannot afford, because the window IS the property. Same trap
 * `verify-quote-gate.js` records.
 *
 * ⚠️ Traps, each of which reads as the feature being broken:
 *  - the age gate key is `7oh_age`, NOT `7oh_age_ok`.
 *  - the pay panel is reachable at `?preview=pay` without placing an order.
 *  - the CopyField label is uppercased by CSS, so its DOM text is "Answer",
 *    not "ANSWER" — and the NEW chip sits in the same div, making it
 *    "AnswerNEW". Match on a substring, never on exact text.
 *  - 🔴 **REBUILD before re-running, and check the build actually finished.**
 *    `next start` serves whatever is in `.next`, so a killed or skipped build
 *    silently tests the PREVIOUS code. Verifying case 2 against a deliberately
 *    ungated build reported a clean pass first time round for exactly that
 *    reason — the check was fine, the bundle was stale. Treat an unexpected
 *    pass as a stale build before concluding the assertion is vacuous.
 */
const { chromium } = require('@playwright/test');

const PORT = process.env.PORT || 3210;
const BASE = `http://localhost:${PORT}`;
const EXE = process.env.PW_CHROMIUM_PATH || undefined;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

/** The two values as they appear on the pay panel, or null if absent. */
async function readPanel(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('div')].filter(d => {
      const t = d.textContent || '';
      return /^(Security question|Answer)/.test(t.trim()) && d.querySelector('button');
    });
    const out = {};
    for (const r of rows) {
      const label = (r.textContent || '').trim();
      const val = r.parentElement?.querySelector('[style*="word"], span, div');
      out[label.startsWith('Security question') ? 'question' : 'answer'] =
        (r.parentElement?.textContent || '').replace(label, '').trim();
    }
    return out;
  });
}

/** Is the security question block on screen at all? */
async function hasSecurityFields(page) {
  return page.evaluate(() =>
    !!document.body.innerText.match(/Security question/i)
    && !!document.body.innerText.match(/Set the security question above/i));
}

async function openPay(page, { stub, delayMs = 400 } = {}) {
  await page.route('**/api/payment-info', async route => {
    if (delayMs) await new Promise(r => setTimeout(r, delayMs));
    if (stub === 'fail') return route.fulfill({ status: 500, body: '{}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(stub) });
  });
  await page.addInitScript(() => {
    try { localStorage.setItem('7oh_age', '1'); } catch {}
  });
  await page.goto(`${BASE}/cart?preview=pay`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Order confirmed', { timeout: 15000 });
}

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });

  // 1 — the STORED values are what a customer sees, not the built-in ones.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await openPay(page, { stub: { autodeposit: false, question: 'Favourite tree?', answer: 'maple' } });
    await page.waitForSelector('text=Favourite tree?', { timeout: 8000 }).catch(() => {});
    const txt = await page.innerText('body');
    console.log('\n1 · stored values reach the pay panel');
    ok(/Favourite tree\?/.test(txt), 'the stored question is shown');
    ok(/maple/.test(txt), 'the stored answer is shown');
    ok(!/What's the password\?/.test(txt), 'the built-in default is NOT shown alongside it');
    await page.close();
  }

  // 2 — 🔴 the fields do not APPEAR and then CHANGE. Someone who copied the
  // first value would send money against a password the store has replaced.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await openPay(page, { stub: { autodeposit: false, question: 'Favourite tree?', answer: 'maple' }, delayMs: 2500 });
    console.log('\n2 · nothing is shown until the live values land');
    const early = await page.innerText('body');
    ok(!/Security question/i.test(early), 'no security field while the request is in flight');
    ok(!/What's the password\?/.test(early), 'the default is never flashed first');
    await page.waitForSelector('text=Favourite tree?', { timeout: 8000 });
    ok(true, 'the field appears once the value is known');
    await page.close();
  }

  // 3 — a FAILED request still shows a password, from the built-in default.
  // A pay panel that shows none is the lost order this fallback exists for.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await openPay(page, { stub: 'fail' });
    await page.waitForTimeout(1200);
    console.log('\n3 · a failed settings request falls back, it does not blank');
    ok(await hasSecurityFields(page), 'the security question block still renders');
    const txt = await page.innerText('body');
    ok(/What's the password\?/.test(txt), 'the built-in default is shown');
    await page.close();
  }

  // 4 — auto-deposit ON hides the whole block, and must not leave the retired
  // "no security question needed" sentence behind.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await openPay(page, { stub: { autodeposit: true, question: 'Favourite tree?', answer: 'maple' } });
    await page.waitForTimeout(1200);
    console.log('\n4 · auto-deposit ON hides the security fields');
    ok(!(await hasSecurityFields(page)), 'no security question block');
    const txt = await page.innerText('body');
    ok(!/no security question/i.test(txt), 'the retired sentence is not resurrected');
    ok(/Send to/i.test(txt), 'the address is still shown');
    await page.close();
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
