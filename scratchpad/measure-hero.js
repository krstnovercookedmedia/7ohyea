// The home page hero on a phone: what order the blocks come in, how much air is
// between them, and where the first product lands.
//
// ⚠️ Two sandbox traps baked in. The age gate is a fixed overlay, so it has to be
// dismissed via localStorage or every screenshot is the splash screen. And the
// hero photo is a carousel that fades in — wait for the image to decode or the
// frame measures as an empty dark band.
const { chromium } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:3130';

async function run(page, w, h, label) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('7oh_age', '1'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1500);

  const out = await page.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top + window.scrollY), bottom: Math.round(b.bottom + window.scrollY), h: Math.round(b.height) };
    };
    const col = document.querySelector('.hero-banner .grid-hero > div');
    const order = [...(col?.children || [])]
      .filter(el => getComputedStyle(el).display !== 'none')
      .map(el => ({ cls: el.className.split(' ')[0], order: getComputedStyle(el).order, top: Math.round(el.getBoundingClientRect().top + window.scrollY) }))
      .sort((a, b) => a.top - b.top);
    return {
      order,
      timer: r('.hero-row-timer'),
      stats: r('.hero-stats'),
      cta: r('.hero-row-cta'),
      photo: r('.hero-photo-mobile'),
      h1Hero: r('.hero-row-h1'),
      h1Below: r('.home-h1-mobile'),
      topPicks: r('.grid-4col'),
      firstProduct: r('.product-card-hover'),
      aboutBtn: [...document.querySelectorAll('a')].filter(a => /About our 7OH/i.test(a.textContent || '')).length,
      eyebrowWhere: [...document.querySelectorAll('.eyebrow')].filter(e => /where most people start/i.test(e.textContent || '')).length,
      h1Count: document.querySelectorAll('h1').length,
      h1Text: [...document.querySelectorAll('h1')].map(e => e.textContent.trim().slice(0, 60)),
      viewportH: window.innerHeight,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

  console.log('\n== ' + label + ' (' + w + 'x' + h + ') ==');
  console.log('running order :', out.order.map(o => o.cls + '(' + o.order + ')').join(' → '));
  const gap = (a, b) => (a && b ? b.top - a.bottom : null);
  console.log('stats → CTA   :', gap(out.stats, out.cta), 'px');
  console.log('CTA → photo   :', gap(out.cta, out.photo), 'px');
  console.log('photo bottom  :', out.photo && out.photo.bottom);
  console.log('first product :', out.firstProduct && out.firstProduct.top, 'px  (viewport', out.viewportH + ')');
  console.log('h1 count      :', out.h1Count, out.h1Text);
  console.log('h1 in hero    :', out.h1Hero ? 'VISIBLE' : 'not rendered');
  console.log('h1 below email:', out.h1Below ? 'at ' + out.h1Below.top : 'not rendered');
  console.log('"About our 7OH" links:', out.aboutBtn, ' "Where most people start":', out.eyebrowWhere);
  console.log('horizontal overflow  :', out.overflow);
  return out;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await browser.newPage();
  await run(page, 390, 844, 'phone');
  await page.screenshot({ path: 'scratchpad/hero-390.png' });
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'scratchpad/hero-390-scrolled.png' });
  await run(page, 360, 800, 'small phone');
  await run(page, 1280, 900, 'desktop');
  await page.screenshot({ path: 'scratchpad/hero-1280.png' });
  await browser.close();
})();
