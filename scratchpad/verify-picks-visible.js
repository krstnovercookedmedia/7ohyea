// Top Picks cards that are CLICKABLE BUT INVISIBLE.
//
// Client, 2026-09-10 (Signal): "I can actually click on the missing items but
// they arent showing" / "they show for a sec when refreshing the page" /
// "only happened after I tried to change the top picks".
//
// The mechanism this reproduces: the home page seeds `useState(PRODUCTS)`, so
// the first paint uses the built-in FEATURED_IDS, and AnimateIn reveals those
// cards by adding `visible` to the DOM node directly. When /api/products
// resolves, `featured` is recomputed from the owner's real picks — and a
// product that survives at a DIFFERENT INDEX gets a new `delay-N` class, so
// React rewrites the whole className attribute and takes `visible` with it.
// AnimateIn's effect has `[]` deps and never runs again, so the card stays at
// opacity 0 forever, still laid out and still clickable.
//
//   npm run build && npx next start -p 3187 &
//   PW_CHROMIUM_PATH=... PORT=3187 node scratchpad/verify-picks-visible.js
//
// ⚠️ The sandbox has no Supabase, so an unstubbed run renders the built-in
// four — the one healthy case that cannot reproduce this.
const { chromium } = require('playwright');

const PORT = process.env.PORT || '3187';
const FEATURED_IDS = ['berry-cherry-15', 'blue-razz-30', 'fruit-punch-50', 'lemon-mit-100'];

(async () => {
  const base = await (await fetch(`http://127.0.0.1:${PORT}/api/products`)).json();
  const all = base.products || [];

  // The owner's picks, as if changed in /admin: keep two of the built-ins but
  // push something ahead of them so their index — and therefore their delay
  // class — moves. That shift is the whole bug.
  const ahead = all.find(p => !FEATURED_IDS.includes(p.id));
  const picks = [ahead.id, 'berry-cherry-15', 'blue-razz-30'];
  const order = all.map(p => p.id).filter(id => picks.includes(id));
  const products = all.map(p => ({ ...p, featured: picks.includes(p.id) }));
  const body = JSON.stringify({ products });

  console.log(`seeded order : ${all.map(p => p.id).filter(id => FEATURED_IDS.includes(id)).join(', ')}`);
  console.log(`owner's picks: ${order.join(', ')}\n`);

  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 2560, height: 1000 } });
  await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
  await page.route('**/api/products', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body }));
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.home-picks .product-card-hover', { timeout: 20000 });

  const read = async (label) => {
    const rows = await page.evaluate(() => {
      const wraps = [...document.querySelectorAll('.home-picks .grid-4col > .animate-in')];
      return wraps.map(w => ({
        id: (w.querySelector('a[href^="/product/"]')?.getAttribute('href') || '').split('/').pop(),
        cls: w.className,
        opacity: getComputedStyle(w).opacity,
        // Laid out and hit-testable? That is what "I can click it" means.
        w: Math.round(w.getBoundingClientRect().width),
        h: Math.round(w.getBoundingClientRect().height),
      }));
    });
    console.log(`--- ${label}`);
    for (const r of rows) {
      const bad = Number(r.opacity) < 0.99;
      console.log(`  ${bad ? 'INVISIBLE' : '  visible '}  opacity ${r.opacity.padEnd(4)}  `
        + `${String(r.w).padStart(4)}x${String(r.h).padStart(3)}  ${String(r.id).padEnd(20)} [${r.cls}]`);
    }
    return rows;
  };

  // Let the catalogue swap land and any transition finish.
  await page.waitForTimeout(2500);
  const settled = await read('after /api/products resolves (no scrolling)');

  // Scrolling is the only other reveal path; if it recovers, the bug is
  // "revealed late" rather than "never revealed".
  await page.locator('.home-picks').scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const scrolled = await read('after scrolling Top Picks into view');

  const broken = scrolled.filter(r => Number(r.opacity) < 0.99);
  console.log(`\n${broken.length} of ${scrolled.length} cards invisible after scrolling`
    + `${broken.length ? ' <-- REPRODUCED' : ''}`);
  await page.locator('.home-picks').screenshot({ path: 'scratchpad/picks-invisible.png' });
  await browser.close();
  process.exitCode = broken.length ? 1 : 0;
  void settled;
})();
