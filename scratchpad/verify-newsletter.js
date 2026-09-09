// Newsletter panel: the photo must sit BEHIND the copy on a phone, with the
// text on flat red and a band of photograph below the last line.
const { chromium } = require('playwright');

// ⚠️ Was hardcoded to :3123, which means it dies with ERR_CONNECTION_REFUSED
// the moment you start `next start` on any other port — and it reads as the
// script being broken rather than the port being wrong. Same trap
// measure-shop.js had. Takes PORT like the rest of scratchpad/ now.
const BASE = process.env.BASE || `http://localhost:${process.env.PORT || '3123'}`;

async function measure(page, w, h, label) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('7oh_age', '1'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelector('.grid-2col-newsletter').scrollIntoView({ block: 'center' }));
  // ⚠️ The photo is lazy (it is below the fold), so a screenshot taken before it
  // decodes shows .nl-photo's own `background: var(--forest-deep)` — a near-black
  // band that reads exactly like a broken image. Wait for the real thing.
  await page.waitForFunction(() => { const i = document.querySelector('.nl-photo img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 });
  await page.waitForTimeout(300);

  const out = await page.evaluate(() => {
    const card = document.querySelector('.grid-2col-newsletter');
    if (!card) return { error: 'no panel' };
    const copy = card.querySelector('.nl-copy');
    const photo = card.querySelector('.nl-photo');
    const img = photo && photo.querySelector('img');
    const scrim = card.querySelector('.nl-scrim');
    const r = el => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; };
    const last = card.querySelector('.nl-copy p:last-of-type');
    return {
      card: r(card),
      copy: r(copy),
      photo: r(photo),
      img: img ? { src: img.currentSrc || img.src, ...r(img) } : null,
      scrim: scrim ? r(scrim) : null,
      lastLine: last ? { text: last.textContent.trim().slice(0, 24), ...r(last) } : null,
      overlap: copy && photo,
      cols: getComputedStyle(card).gridTemplateColumns,
      rows: getComputedStyle(card).gridTemplateRows,
      copyZ: copy ? getComputedStyle(copy).zIndex : null,
      objPos: img ? getComputedStyle(img).objectPosition : null,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      // anything sticking out of the viewport?
      scrimStops: scrim ? getComputedStyle(scrim).backgroundImage.slice(0, 160) : null,
      overRight: [...card.querySelectorAll('*')]
        .filter(el => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
        .map(el => el.className || el.tagName),
    };
  });
  console.log('\n== ' + label + ' (' + w + 'x' + h + ') ==');
  console.log(JSON.stringify(out, null, 1));
  return out;
}

// White-on-background contrast, sampled from the rendered pixels rather than
// reasoned about: the panel's background on a phone is a photograph under two
// gradients, so the only honest way to know what the text sits on is to read
// the painted colours back out. A gradient computed by hand cannot account for
// the picture beneath it.
function lum(r, g, b) {
  const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
async function worstContrast(page, sel) {
  // Sample the panel background at the vertical band each line of copy occupies,
  // with the text itself hidden so we read the ground and not the glyphs.
  const boxes = await page.evaluate(s => {
    const card = document.querySelector('.grid-2col-newsletter');
    const cb = card.getBoundingClientRect();
    return [...document.querySelectorAll(s)].map(el => {
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.left - cb.left), y: Math.round(b.top - cb.top), w: Math.round(b.width), h: Math.round(b.height), text: el.textContent.trim().slice(0, 20) };
    });
  }, sel);
  await page.evaluate(s => { document.querySelectorAll(s).forEach(el => el.style.visibility = 'hidden'); }, sel);
  const card = await page.$('.grid-2col-newsletter');
  const buf = await card.screenshot();
  await page.evaluate(s => { document.querySelectorAll(s).forEach(el => el.style.visibility = ''); }, sel);
  const png = require('sharp')(buf);
  const { data, info } = await png.raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => { const i = (y * info.width + x) * info.channels; return [data[i], data[i + 1], data[i + 2]]; };
  const out = [];
  for (const b of boxes) {
    let worst = 99;
    for (let y = Math.max(0, b.y); y < Math.min(info.height, b.y + b.h); y += 2) {
      for (let x = Math.max(0, b.x); x < Math.min(info.width, b.x + b.w); x += 4) {
        const [r, g, bl] = px(x, y);
        const c = 1.05 / (lum(r, g, bl) + 0.05);
        if (c < worst) worst = c;
      }
    }
    out.push({ text: b.text, contrast: Math.round(worst * 100) / 100 });
  }
  return out;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await browser.newPage();

  const m = await measure(page, 390, 844, 'phone');
  // Photo must cover the whole card, and the copy must be inside it.
  console.log('\nphoto covers card:', m.photo.top === m.card.top && m.photo.bottom === m.card.bottom);
  console.log('copy sits over photo:', m.copy.top >= m.photo.top && m.copy.bottom <= m.photo.bottom);
  console.log('photo band below last line:', m.card.bottom - m.lastLine.bottom, 'px');
  await page.screenshot({ path: 'scratchpad/nl-390.png' });
  console.log('\nwhite-on-background contrast, phone:');
  for (const r of await worstContrast(page, '.nl-copy h2, .nl-copy p, .nl-copy span.mono'))
    console.log('  ' + String(r.contrast).padStart(5) + ':1  ' + r.text);

  await measure(page, 360, 800, 'small phone');
  await measure(page, 1280, 900, 'desktop');
  const d = await page.evaluate(() => {
    const card = document.querySelector('.grid-2col-newsletter');
    return { rect: card.getBoundingClientRect().height, cols: getComputedStyle(card).gridTemplateColumns };
  });
  console.log('\ndesktop unchanged (two columns):', d.cols);
  await page.screenshot({ path: 'scratchpad/nl-1280.png' });

  await browser.close();
})();
