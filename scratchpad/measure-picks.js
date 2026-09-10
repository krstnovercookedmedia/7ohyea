// Top Picks across widths, with a variable number of featured products.
//
// Client, 2026-09-10 (photo of an ultrawide): "top picks is having issues in
// wide screen". Cause: `.grid-4col` is `repeat(4, 1fr)`, and the owner has
// ticked only TWO products as featured — so the two cards render at a quarter
// of the row each and the right half is empty. It reads as a broken layout
// rather than as a short list, which is the same complaint the FEATURED_IDS
// constant produced when it went stale at three.
//
//   npm run build && npx next start -p 3181 &
//   PW_CHROMIUM_PATH=... PORT=3181 node scratchpad/measure-picks.js
//
// ⚠️ The sandbox has no Supabase, so the page falls back to FEATURED_IDS and
// renders FOUR — the healthy case, which cannot reproduce this. /api/products
// is stubbed per run with `featured` set on exactly N products.
const { chromium } = require('playwright');

const PORT = process.env.PORT || '3181';
// 1024 and 768 are the two breakpoints where a rail stops being full-width;
// both sides of each are measured, because the cap must NOT apply below them.
const WIDTHS = [820, 1024, 1025, 1280, 1920, 2560, 3440];
const COUNTS = [1, 2, 3, 4];

(async () => {
  // Take the real payload once, then re-serve it with `featured` rewritten.
  // Fetching per request would make the page wait out its own timeout (the
  // sandbox's /api/products takes ~7s) and keep the seeded catalogue instead.
  const base = await (await fetch(`http://127.0.0.1:${PORT}/api/products`)).json();
  const all = base.products || [];

  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });

  for (const n of COUNTS) {
    const products = all.map((p, i) => ({ ...p, featured: i < n }));
    const body = JSON.stringify({ products });
    console.log(`\n===== ${n} featured product${n === 1 ? '' : 's'} =====`);

    for (const width of WIDTHS) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
      await page.route('**/api/products', r =>
        r.fulfill({ status: 200, contentType: 'application/json', body }));
      await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.home-picks .product-card-hover', { timeout: 20000 });
      await page.waitForTimeout(500);

      const m = await page.evaluate(() => {
        const grid = document.querySelector('.home-picks .product-rail');
        const head = document.querySelector('.home-picks-head');
        const cards = [...document.querySelectorAll('.home-picks .product-card-hover')];
        const g = grid.getBoundingClientRect();
        const h = head.getBoundingClientRect();
        const boxes = cards.map(c => c.getBoundingClientRect());
        // The gap between the last card's right edge and the row's — the
        // number that reads as "broken" rather than "short".
        // Measured against the HEADING row, not the grid: once the grid caps
        // itself the grid's own right edge is flush with its last card, so the
        // old reading would report 0 for a row that is still stranded. The
        // heading spans the full container at every width, so it is the honest
        // reference for "how much of the row is empty".
        const dead = boxes.length ? Math.round(h.right - boxes[boxes.length - 1].right) : 0;
        const leadIn = boxes.length ? Math.round(boxes[0].left - h.left) : 0;
        return {
          rowW: Math.round(g.width),
          headW: Math.round(h.width),
          cardW: boxes.length ? Math.round(boxes[0].width) : 0,
          cards: boxes.length,
          left: leadIn,
          dead,
        };
      });

      // Symmetric insets mean a centred short row; a big right-only gap is
      // the bug. Half a card of slack either side is the tolerance.
      const lopsided = Math.abs(m.dead - m.left) > m.cardW * 0.5;
      const flag = lopsided ? '  <-- stranded to one side' : '';
      console.log(`  ${String(width).padStart(4)}px  row ${String(m.rowW).padStart(4)}  `
        + `card ${String(m.cardW).padStart(3)}  `
        + `inset L${String(m.left).padStart(3)} R${String(m.dead).padStart(4)}${flag}`);

      if (width === 2560 && (n === 2 || n === 4)) {
        await page.locator('.home-picks').screenshot({ path: `scratchpad/picks-${n}-2560.png` });
      }
      await page.close();
    }
  }

  console.log('\nheadW should equal rowW at every width — both are inside .wrap.');
  await browser.close();
})();
