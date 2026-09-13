// Does the notice actually STAY on screen when you scroll — and did making it
// stick break anything that stacks near the header?
//
// The stacking question is the real risk: `position: sticky` creates a stacking
// context whatever its z-index, so everything inside `.site-top` (the header at
// 100, and the mobile sheet at 99 which Header renders) is now capped at the
// wrapper's 100. The bottom nav (101) MUST stay above it, or Close becomes
// untappable — the trap the admin drawer already shipped with once.
const { chromium } = require('playwright');

const PORT = process.env.PORT || 3000;
const EXEC = process.env.PW_CHROMIUM_PATH || undefined;

(async () => {
  const browser = await chromium.launch({ executablePath: EXEC });
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
    await page.goto(`http://localhost:${PORT}/shop`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.product-card-hover', { timeout: 25000 }).catch(() => {});

    const read = () => page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      const n = r('.site-notice'), hd = r('header');
      return {
        y: window.scrollY,
        noticeTop: n ? Math.round(n.top) : null,
        noticeBottom: n ? Math.round(n.bottom) : null,
        headerTop: hd ? Math.round(hd.top) : null,
        // On screen means inside the viewport, not merely laid out.
        onScreen: n ? n.bottom > 0 && n.top < window.innerHeight : false,
        // The two must be flush: a gap or an overlap is the failure mode.
        gap: n && hd ? Math.round(hd.top - n.bottom) : null,
      };
    });

    const before = await read();
    await page.evaluate(() => window.scrollTo(0, 1400));
    await page.waitForTimeout(350);
    const after = await read();

    // What is actually painted at the notice's own coordinates after scrolling?
    // getBoundingClientRect says where a box IS; only a hit test says whether
    // anything is drawn on top of it.
    const hit = await page.evaluate(() => {
      const n = document.querySelector('.site-notice');
      if (!n) return 'no bar';
      const b = n.getBoundingClientRect();
      const el = document.elementFromPoint(Math.round(b.left + 12), Math.round(b.top + b.height / 2));
      return el ? (el.closest('.site-notice') ? 'the notice' : `${el.tagName.toLowerCase()}.${el.className || '?'}`) : 'nothing';
    });

    console.log(
      `${w}px  before: top=${before.noticeTop} onScreen=${before.onScreen}` +
      `  | after scroll to ${after.y}: top=${after.noticeTop} onScreen=${after.onScreen}` +
      ` headerTop=${after.headerTop} gap=${after.gap}px  painted-at-bar: ${hit}`,
    );

    if (w === 390) {
      // The documented z-order requirement: bottom nav above the sheet's
      // Close, with the sheet now inside a stacking context it was not in.
      await page.evaluate(() => window.scrollTo(0, 0));
      const menu = page.locator('.bn-tab').last();
      await menu.click().catch(() => {});
      await page.waitForTimeout(300);
      const z = await page.evaluate(() => {
        const bn = document.querySelector('.bottom-nav');
        if (!bn) return 'no bottom nav';
        const b = bn.getBoundingClientRect();
        const el = document.elementFromPoint(Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2));
        return el && el.closest('.bottom-nav') ? 'bottom nav is on top ✓' : `covered by ${el?.tagName.toLowerCase()}`;
      });
      console.log(`       sheet open → ${z}`);
    }
    await page.close();
  }
  await browser.close();
})();
