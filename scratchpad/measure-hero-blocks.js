// Where the hero's blocks sit, at rest, on a phone. The number that matters for
// this change is `photoTop`: the client asked that her face stay exactly where
// it is when the page lands, so anything added above it must cost zero height.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3140';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  for (const w of [390, 360]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await p.evaluate(() => localStorage.setItem('7oh_age', '1'));
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(1600);
    const m = await p.evaluate(() => {
      const top = s => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return Math.round(r.top + window.scrollY); };
      const box = document.querySelector('.ship-countdown') || document.querySelector('.hero-row-timer > div > div');
      const br = box ? box.getBoundingClientRect() : null;
      return {
        timerBoxTop: br ? Math.round(br.top + window.scrollY) : null,
        timerBoxH: br ? Math.round(br.height) : null,
        statsTop: top('.hero-stats'), ctaTop: top('.hero-row-cta'),
        photoTop: top('.hero-photo-mobile'), firstProduct: top('.product-card-hover'),
        marks: !!document.querySelector('.pay-marks'),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    console.log(w + 'px  box@' + m.timerBoxTop + ' h' + m.timerBoxH + '  stats@' + m.statsTop + '  cta@' + m.ctaTop + '  PHOTO@' + m.photoTop + '  product@' + m.firstProduct + '  marks:' + m.marks + '  overflow:' + m.overflow);
    await ctx.close();
  }
  await b.close();
})();
