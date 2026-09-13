// What the notice bar costs at the top of a page, and whether it wraps.
//
// ⚠️ Two sandbox traps, both recorded in CLAUDE.md and both live here:
//   * /api/products waits out its timeout (~7s), so wait for .product-card-hover
//     rather than a fixed timeout or you measure an empty grid;
//   * that failed fetch raises the "Live prices couldn't be loaded" notice,
//     which adds ~79px production does not have. Subtract it before comparing
//     to the 421px figure in CLAUDE.md.
const { chromium } = require('playwright');

const PORT = process.env.PORT || 3000;
const BASE = `http://localhost:${PORT}`;
const EXEC = process.env.PW_CHROMIUM_PATH || undefined;
const WIDTHS = [320, 360, 390, 412, 768, 1280];

(async () => {
  const browser = await chromium.launch({ executablePath: EXEC });
  for (const width of WIDTHS) {
    // An explicit context, because the permanence column below opens a second
    // page IN IT — `browser.newPage()` makes an implicit one that refuses that.
    const ctx = await browser.newContext({ viewport: { width, height: 844 } });
    // Pass the age gate so it is not covering what we measure.
    await ctx.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/shop`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.product-card-hover', { timeout: 25000 }).catch(() => {});

    const m = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const box = (s) => { const e = q(s); return e ? e.getBoundingClientRect() : null; };
      const notice = box('.site-notice');
      const card = document.querySelector('.product-card-hover');
      const lh = notice ? parseFloat(getComputedStyle(q('.site-notice-text')).lineHeight) : 0;
      const th = notice ? box('.site-notice-text').height : 0;
      return {
        noticeH: notice ? Math.round(notice.height) : 0,
        lines: lh ? Math.round(th / lh) : 0,
        firstCardTop: card ? Math.round(card.getBoundingClientRect().top + window.scrollY) : null,
        // Does anything paint past the right edge? The bar is the only new
        // full-width element, and <html> is overflow-x: clip so the document
        // reports zero either way — compare the element instead.
        overflows: notice ? Math.round(notice.right) > document.documentElement.clientWidth : false,
      };
    });

    // 🔴 The × is back and the dismiss is PERMANENT again (client, 2026-09-13:
    // "a big X so that they can click it away like before" · "once it's clicked
    // away it shouldn't come back for future visits"). So there are two
    // disappearance facts to prove and they pull in opposite directions — it
    // must go when clicked, and it must STAY gone in a browser that has never
    // seen this page before but shares the same storage.
    //
    // ⚠️ A reload cannot tell localStorage from sessionStorage: both survive
    // one. The permanence column therefore opens a page in the SAME context
    // (shared origin storage, fresh document), which is what a return visit
    // actually is. A `newContext()` would wipe localStorage and always report
    // the bar back, i.e. it would pass against a broken sessionStorage build.
    const xBox = await page.evaluate(() => {
      const b = document.querySelector('.site-notice-x');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });
    await page.click('.site-notice-x').catch(() => {});
    const afterClick = await page.evaluate(() => {
      const e = document.querySelector('.site-notice');
      return e ? getComputedStyle(e).display : 'absent';
    });
    const p2 = await ctx.newPage();
    await p2.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    const next = await p2.evaluate(() => {
      const e = document.querySelector('.site-notice');
      return e ? getComputedStyle(e).display : 'absent';
    });
    await p2.close();

    console.log(
      `${String(width).padStart(4)}px  bar ${String(m.noticeH).padStart(3)}px (${m.lines} line${m.lines === 1 ? '' : 's'})` +
      `  firstCard ${m.firstCardTop}  overflow ${m.overflows ? 'YES' : 'no'}` +
      `  | × ${xBox ? `${xBox.w}×${xBox.h}` : 'MISSING'}` +
      `  clicked: ${afterClick} ${afterClick === 'none' || afterClick === 'absent' ? '✓' : '✗ STAYS'}` +
      `  next visit: ${next} ${next === 'none' ? '✓ gone' : '✗ CAME BACK'}`,
    );
    await ctx.close();
  }
  await browser.close();
})();
