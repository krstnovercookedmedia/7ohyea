/**
 * Drives the TESTING.md checklist against a LOCAL build, in a real Chromium.
 *
 * ⚠️ This is NOT the live site. The sandbox has no egress to 7ohyea.ca, no
 * Supabase and no carrier keys, so it covers the storefront and the checkout
 * form only — the sections whose behaviour comes from code rather than from a
 * live account. Everything it cannot reach is reported as SKIP, with why, so a
 * clean run is never mistaken for a full pass.
 *
 *   PORT=3311 node scratchpad/run-testing-md.js
 */
const { chromium } = require('playwright');

const PORT = process.env.PORT || 3311;
const BASE = `http://localhost:${PORT}`;
const EXE = process.env.PW_CHROMIUM_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';

const results = [];
const pass = (id, what, detail) => results.push({ id, state: 'PASS', what, detail: detail || '' });
const fail = (id, what, detail) => results.push({ id, state: 'FAIL', what, detail: detail || '' });
const skip = (id, what, detail) => results.push({ id, state: 'SKIP', what, detail: detail || '' });

async function check(id, what, fn) {
  try {
    const d = await fn();
    if (d && d.skip) skip(id, what, d.why);
    else if (d && d.bad) fail(id, what, d.bad);
    else pass(id, what, (d && d.note) || '');
  } catch (e) {
    fail(id, what, String(e.message || e).split('\n')[0].slice(0, 160));
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();

  // ── 2. Storefront ────────────────────────────────────────────────────────
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });

  await check('2.1a', 'Age gate appears on first visit', async () => {
    const gate = page.locator('.age-gate');
    if (!(await gate.count())) return { bad: 'no .age-gate in the page' };
    if (!(await gate.first().isVisible())) return { bad: 'age gate is in the DOM but not visible' };
    return { note: 'visible' };
  });

  await check('2.1b', 'Passing the gate sticks across a navigation', async () => {
    // The button text varies; take the primary action inside the gate.
    const btn = page.locator('.age-gate button, .age-gate a').first();
    await btn.click();
    await page.waitForTimeout(400);
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);
    const shown = await page.locator('.age-gate').first().isVisible().catch(() => false);
    return shown ? { bad: 'gate reappeared on the next page' } : { note: 'stayed passed' };
  });

  await check('2.2', 'Notice bar has an × and the dismiss is permanent', async () => {
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    const bar = page.locator('.site-notice');
    if (!(await bar.count())) return { skip: true, why: 'SITE_NOTICE is switched off in this build' };
    const x = bar.locator('button').first();
    if (!(await x.count())) return { bad: 'no × button on the notice bar' };
    const box = await x.boundingBox();
    await x.click();
    await page.waitForTimeout(300);
    if (await bar.first().isVisible().catch(() => false)) return { bad: 'bar still visible after clicking ×' };
    // A SECOND PAGE IN THE SAME CONTEXT — a new context wipes localStorage and
    // would pass against a broken sessionStorage implementation.
    const p2 = await ctx.newPage();
    await p2.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await p2.waitForTimeout(500);
    const back = await p2.locator('.site-notice').first().isVisible().catch(() => false);
    await p2.close();
    return back
      ? { bad: 'bar came back on a later visit — dismiss is not permanent' }
      : { note: `× is ${Math.round(box.width)}×${Math.round(box.height)}px; stayed gone on a later page` };
  });

  await check('2.3', 'Home page has no invisible-but-laid-out content', async () => {
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    // Scroll in steps so the IntersectionObserver and the scroll backstop both
    // get a chance, then settle — measuring mid-transition reports false hits.
    for (let y = 0; y < 6000; y += 400) {
      await page.evaluate(v => window.scrollTo(0, v), y);
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(900);
    const ghosts = await page.$$eval('.animate-in', els => els
      .filter(el => {
        const r = el.getBoundingClientRect();
        return r.height > 20 && parseFloat(getComputedStyle(el).opacity) < 0.5;
      })
      .map(el => (el.textContent || '').trim().slice(0, 40)));
    return ghosts.length
      ? { bad: `${ghosts.length} block(s) take up space at opacity 0: ${ghosts.join(' | ')}` }
      : { note: 'every revealed block is visible' };
  });

  await check('2.4', 'No category+strength pair empties the shop grid', async () => {
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    // /api/products waits out its timeout here (~7s) before falling back to the
    // bundled catalogue, so wait for a card rather than a fixed delay.
    await page.waitForSelector('.product-card-hover', { timeout: 30000 });
    const sels = page.locator('select');
    const n = await sels.count();
    if (n < 2) return { bad: `expected 2 filter dropdowns, found ${n}` };
    const cats = await sels.nth(0).locator('option').evaluateAll(o => o.map(x => x.value));
    const empties = [];
    for (const c of cats) {
      await sels.nth(0).selectOption(c);
      await page.waitForTimeout(250);
      const strengths = await sels.nth(1).locator('option').evaluateAll(o => o.map(x => x.value));
      for (const s of strengths) {
        await sels.nth(1).selectOption(s);
        await page.waitForTimeout(200);
        if (await page.locator('.product-card-hover').count() === 0) empties.push(`${c} + ${s}`);
      }
    }
    return empties.length
      ? { bad: `empty grid for: ${empties.join(', ')}` }
      : { note: `${cats.length} categories × their strengths, none empty` };
  });

  await check('2.5', 'Dispatch timer uses words, not a clock', async () => {
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ship-inline', { timeout: 20000 });
    const t = (await page.locator('.ship-inline').first().innerText()).replace(/\s+/g, ' ').trim();
    if (/\d{1,2}:\d{2}:\d{2}/.test(t)) return { bad: `reads as a clock: "${t}"` };
    if (!/order and pay within/i.test(t)) return { bad: `missing "order and pay within": "${t}"` };
    return { note: t };
  });

  // ── 3. Product page ──────────────────────────────────────────────────────
  await check('3.2', 'A powder sells by WEIGHT, never as a pack', async () => {
    await page.goto(BASE + '/product/powder-7oh-81', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.pack-grid', { timeout: 20000 });
    const labels = await page.locator('.pack-grid button').evaluateAll(b => b.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
    const packish = labels.filter(l => /-pack|\bunits?\b/i.test(l));
    if (packish.length) return { bad: `pack wording on a powder: ${packish.join(' | ')}` };
    const grams = labels.filter(l => /\bg\b/.test(l));
    if (!grams.length) return { bad: `no gram labels found: ${labels.join(' | ')}` };
    return { note: grams.slice(0, 4).join(' · ') };
  });

  await check('3.1', 'Tablet pack tiles update the price', async () => {
    await page.goto(BASE + '/product/berry-cherry-15', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.pack-grid', { timeout: 20000 });
    const tiles = page.locator('.pack-grid button');
    const count = await tiles.count();
    if (count < 2) return { bad: `only ${count} pack tiles` };
    const priceOf = () => page.locator('.buy-row button.btn-primary').first().innerText();
    await tiles.nth(0).click(); await page.waitForTimeout(200);
    const a = await priceOf();
    await tiles.nth(count - 1).click(); await page.waitForTimeout(200);
    const b = await priceOf();
    return a === b
      ? { bad: `price did not change between the smallest and largest pack (${a})` }
      : { note: `${a.replace(/\s+/g, ' ')} → ${b.replace(/\s+/g, ' ')}` };
  });

  await check('3.4', 'Add to cart increments the cart', async () => {
    const before = await page.locator('.bn-tab, header').innerText().catch(() => '');
    await page.locator('.buy-row button.btn-primary').first().click();
    await page.waitForTimeout(900);
    const txt = await page.locator('.buy-row button.btn-primary').first().innerText();
    return /added/i.test(txt) ? { note: txt.trim() } : { bad: `button says "${txt.trim()}" after add`, before };
  });

  // ── 4. Checkout ──────────────────────────────────────────────────────────
  await check('4.1', 'A 3-character postal code is refused', async () => {
    await page.goto(BASE + '/cart', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    // Two "Continue to checkout" buttons exist (summary card + sticky footer)
    // and one is display:none at each width — :visible or the click is swallowed.
    const cont = page.locator('button:visible', { hasText: /continue to checkout/i }).first();
    if (!(await cont.count())) return { bad: 'no visible "Continue to checkout" button — is the cart empty?' };
    await cont.click();
    await page.waitForTimeout(700);
    const postal = page.locator('input[autocomplete="postal-code"]').first();
    if (!(await postal.count())) return { bad: 'no postal-code field on the checkout form' };
    // ⚠️ Validation runs on PLACE ORDER, not on blur — an earlier version of
    // this script filled the field, blurred, found no message and reported a
    // fault that was not there. The rest of the form has to be valid or the
    // postal message is lost among five others.
    const fill = async (sel, v) => {
      const el = page.locator(sel).first();
      if (await el.count()) await el.fill(v);
    };
    await fill('input[autocomplete="name"]', 'Test Person');
    await fill('input[autocomplete="email"]', 'tester@example.com');
    await fill('input[autocomplete="tel"]', '2505550134');
    await fill('input[autocomplete="address-line1"]', '3206 Arrowsmith Rd');
    await fill('input[autocomplete="address-level2"]', 'Nanaimo');
    await postal.fill('V9T');
    const place = page.locator('button:visible', { hasText: /place order/i }).first();
    if (!(await place.count())) return { bad: 'no visible "Place order" button' };
    await place.click();
    await page.waitForTimeout(800);
    const described = await page.evaluate(() => {
      const el = document.querySelector('input[autocomplete="postal-code"]');
      const id = el && el.getAttribute('aria-describedby');
      const msg = id && document.getElementById(id);
      return msg ? msg.textContent.trim() : '';
    });
    if (!described) return { bad: 'no validation message shown for an incomplete postal code' };
    if (!/V\d[A-Z]\s?\d[A-Z]\d/i.test(described)) {
      return { bad: `message does not show the full shape: "${described}"` };
    }
    return { note: described };
  });

  // ── Things this run cannot reach ─────────────────────────────────────────
  skip('1', 'Shipping check (parcel 9×6×2 in, billed 1 lb)', 'needs /admin/dev on the live site — no admin session or carrier keys here');
  skip('4.2-4.6', 'Live shipping rates, carriers, placing an order', 'no SHIPPO_API_KEY / CLICKSHIP_API_KEY in the sandbox');
  skip('5', 'Confirmation email + receipt lines', 'no Resend key; receipt arithmetic is covered by orderLine.test.ts instead');
  skip('6', 'Admin panel (badge, mark paid, ship, cancel, delete)', 'no Supabase credentials — /admin cannot load orders here');
  skip('7', 'Blog from the database', 'no Supabase; only the six bundled fallback posts render here');
  skip('8', 'Kyle only — real label, real tracking link, ClickShip re-quote', 'spends real money / needs the live carrier account');

  // ── Report ───────────────────────────────────────────────────────────────
  const w = Math.max(...results.map(r => r.id.length));
  console.log('\n  TESTING.md — local build, real Chromium, ' + BASE + '\n');
  for (const r of results) {
    const tick = r.state === 'PASS' ? '✅' : r.state === 'FAIL' ? '❌' : '⏭️ ';
    console.log(`  ${tick} ${r.id.padEnd(w)}  ${r.what}`);
    if (r.detail) console.log(`      ${r.detail}`);
  }
  const f = results.filter(r => r.state === 'FAIL').length;
  const p = results.filter(r => r.state === 'PASS').length;
  const s = results.filter(r => r.state === 'SKIP').length;
  console.log(`\n  ${p} passed, ${f} failed, ${s} not reachable from here\n`);

  await browser.close();
  process.exit(f ? 1 : 0);
})();
