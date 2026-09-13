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
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    // Pass the age gate so it is not covering what we measure.
    await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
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

    // Dismiss, reload, and confirm the bar is gone before paint rather than
    // after — the whole point of the pre-paint script.
    await page.evaluate(() => document.querySelector('.site-notice-x')?.click());
    await page.reload({ waitUntil: 'domcontentloaded' });
    const after = await page.evaluate(() => {
      const e = document.querySelector('.site-notice');
      return {
        present: !!e,
        display: e ? getComputedStyle(e).display : 'absent',
        attr: document.documentElement.getAttribute('data-notice-done'),
      };
    });

    // 🔴 AND THEN THE OTHER HALF, which a reload cannot see. Dismissal is
    // per-SESSION (Andrew, 2026-09-13: the bar "disappears after seeing it
    // once"), so a reload staying hidden is correct and says nothing about
    // whether the customer gets it back. A fresh context is a fresh
    // sessionStorage, i.e. the next visit — and it is the only way to tell a
    // session dismiss from the permanent one this replaced.
    const fresh = await browser.newContext({ viewport: { width, height: 844 } });
    const p2 = await fresh.newPage();
    await p2.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
    await p2.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
    const next = await p2.evaluate(() => {
      const e = document.querySelector('.site-notice');
      return e ? getComputedStyle(e).display : 'absent';
    });
    await fresh.close();

    console.log(
      `${String(width).padStart(4)}px  bar ${String(m.noticeH).padStart(3)}px (${m.lines} line${m.lines === 1 ? '' : 's'})` +
      `  firstCard ${m.firstCardTop}  overflow ${m.overflows ? 'YES' : 'no'}` +
      `  | same session: ${after.display} (attr=${after.attr})` +
      `  | next visit: ${next} ${next === 'flex' ? '✓ returns' : '✗ STILL GONE'}`,
    );
    await page.close();
  }
  await browser.close();
})();
