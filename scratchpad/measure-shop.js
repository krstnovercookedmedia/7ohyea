// How far down /shop does the first product sit?
//
// The client's brief is "here's the product right in your face", and the only
// honest way to check that is to measure it. Run it before and after any change
// to the /shop hero, the filter fields or the grid — see "/shop above the fold"
// in CLAUDE.md, which quotes the numbers this prints.
//
//   npm run build
//   npx next start -p 3111 &
//   node scratchpad/measure-shop.js            # or PORT=xxxx
//
// Must be run from the repo root: node resolves `playwright` from this file's
// directory upwards, and it lives in the repo's own node_modules.
//
// ⚠️ Two sandbox traps are handled here rather than left to trip you up:
//
//  1. /api/products takes ~7 seconds in this sandbox (no Supabase, so the call
//     waits out its timeout before falling back to the bundled catalogue). A
//     fixed `waitForTimeout` shorter than that measures an EMPTY grid and reads
//     as "the change broke the shop". This waits for a real `.product-card-hover`.
//
//  2. That same failed fetch raises the "Live prices couldn't be loaded" notice
//     above the grid — 79px that production does not have. It is subtracted, so
//     `firstProductTop` is the production figure. `noticeAdj` says how much was
//     taken off; on a machine with real credentials it will be 0.
const { chromium } = require('playwright');

const PORT = process.env.PORT || '3111';
const VIEWPORTS = [
  ['phone  320x844', { width: 320, height: 844 }],
  ['phone  360x844', { width: 360, height: 844 }],
  ['phone  390x844', { width: 390, height: 844 }],
  ['tablet 768x900', { width: 768, height: 900 }],
  ['desk  1280x900', { width: 1280, height: 900 }],
];

(async () => {
  const browser = await chromium.launch({
    // The image's Chromium (1194) is not the build npm Playwright wants (1234),
    // and `playwright install` is not available here.
    executablePath: process.env.PW_CHROMIUM_PATH
      || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  });

  for (const [label, viewport] of VIEWPORTS) {
    const page = await browser.newPage({ viewport });
    await page.goto(`http://127.0.0.1:${PORT}/shop`, { waitUntil: 'domcontentloaded' });

    // The age gate is an OVERLAY, not a replacement — the page underneath is
    // already laid out, so measuring works either way, but a screenshot would
    // be of the gate. Click through it.
    const gate = await page.$('.age-gate button');
    if (gate) await gate.click();

    await page.waitForSelector('.product-card-hover', { timeout: 30000 });
    await page.waitForTimeout(600);

    const m = await page.evaluate(() => {
      const top = el => (el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null);
      const height = el => (el ? Math.round(el.getBoundingClientRect().height) : null);
      const q = s => document.querySelector(s);
      const clientW = document.documentElement.clientWidth;

      const notice = [...document.querySelectorAll('[role=status]')]
        .find(e => /Live prices/.test(e.textContent));
      const noticeAdj = notice ? Math.round(notice.getBoundingClientRect().height) + 18 : 0;

      return {
        firstProductTop: top(q('.product-card-hover')) - noticeAdj,
        noticeAdj,
        viewportH: window.innerHeight,
        heroBand: height(q('.shop-hero-wrap')),
        filterRow: height(q('.shop-filter-row')),
        // Touch targets: the fields are packed tight, and the 44px floor is the
        // one thing the packing must never buy pixels from.
        fieldHeights: [...document.querySelectorAll('.shop-filter')]
          .map(e => Math.round(e.getBoundingClientRect().height)),
        // 🔴 document.scrollWidth CANNOT see this. <html> is `overflow-x: clip`,
        // so a card painting past the screen edge is clipped rather than
        // scrolled and the page reports zero overflow. Compare each element's
        // own right edge against clientWidth instead.
        overflowing: [...document.querySelectorAll('.shop-hero-wrap *, .shop-controls *')]
          .filter(e => {
            const r = e.getBoundingClientRect();
            return r.width && (r.right > clientW + 0.5 || r.left < -0.5);
          })
          .map(e => `${String(e.className).slice(0, 26)}@${Math.round(e.getBoundingClientRect().right)}`),
      };
    });

    console.log(
      label.padEnd(16),
      `firstProduct=${String(m.firstProductTop).padStart(4)}px`,
      `hero=${String(m.heroBand).padStart(3)}`,
      `filters=${String(m.filterRow).padStart(3)}`,
      `fields=${JSON.stringify(m.fieldHeights)}`,
      m.overflowing.length ? `OVERFLOW ${JSON.stringify(m.overflowing.slice(0, 6))}` : 'no overflow',
      m.noticeAdj ? `(−${m.noticeAdj}px sandbox notice)` : '',
    );
    await page.close();
  }

  await browser.close();
})();
