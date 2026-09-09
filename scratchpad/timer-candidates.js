// Render each candidate photo inside the REAL mobile timer box and read the
// white-on-background contrast back out of the painted pixels.
//
// Overriding `background-image` with addStyleTag rather than rewriting
// globals.css per candidate: the point is to compare crops, and a rebuild
// between each one is both slow and a chance for something else to move.
// The scrim gradient is re-declared with each url() because a CSS
// `background` shorthand replaces every layer, and the FIRST layer is the
// topmost — so the scrim has to precede the photo or the photo covers it.
const { chromium } = require('playwright');
const sharp = require('sharp');

const BASE = process.env.BASE || `http://localhost:${process.env.PORT || '3130'}`;
const SCRIM = 'linear-gradient(180deg, rgba(10,10,12,.24) 0%, rgba(10,10,12,.32) 55%, rgba(10,10,12,.40) 100%)';

function lum(r, g, b) {
  const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

async function shoot(page, file, label) {
  if (file) await page.addStyleTag({ content: `
    @media (max-width: 768px) {
      .ship-countdown {
        background:
          ${SCRIM},
          url('/photos/${file}') center / cover no-repeat,
          rgba(255,255,255,.045) !important;
      }
    }` });
  await page.waitForTimeout(500);

  const box = await page.$('.ship-countdown');
  await box.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);

  // Read the ground, not the glyphs: hide the text, screenshot the panel, then
  // sample the band each line occupies. A gradient over a photograph cannot be
  // reasoned about — the picture underneath is half the answer.
  const lines = await page.evaluate(() => {
    const b = document.querySelector('.ship-countdown');
    const cb = b.getBoundingClientRect();
    const sel = '.ship-countdown h2, .ship-countdown p, .ship-countdown span, .ship-countdown strong, .ship-countdown div';
    const seen = [];
    for (const el of b.querySelectorAll(sel)) {
      if (!el.textContent.trim()) continue;
      if (el.querySelector(sel)) continue;                // leaf text only
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      seen.push({ x: Math.round(r.left - cb.left), y: Math.round(r.top - cb.top), w: Math.round(r.width), h: Math.round(r.height), text: el.textContent.trim().slice(0, 26) });
    }
    return seen;
  });

  await page.evaluate(() => {
    document.querySelectorAll('.ship-countdown *').forEach(el => { if (el.textContent.trim()) el.style.visibility = 'hidden'; });
  });
  const buf = await box.screenshot();
  await page.evaluate(() => {
    document.querySelectorAll('.ship-countdown *').forEach(el => { el.style.visibility = ''; });
  });

  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => { const i = (y * info.width + x) * info.channels; return [data[i], data[i + 1], data[i + 2]]; };

  let worst = 99, worstText = '';
  const rows = [];
  for (const l of lines) {
    let w = 99;
    for (let y = Math.max(0, l.y); y < Math.min(info.height, l.y + l.h); y += 2)
      for (let x = Math.max(0, l.x); x < Math.min(info.width, l.x + l.w); x += 3) {
        const [r, g, b] = px(x, y);
        const c = 1.05 / (lum(r, g, b) + 0.05);
        if (c < w) w = c;
      }
    rows.push({ text: l.text, contrast: Math.round(w * 100) / 100 });
    if (w < worst) { worst = w; worstText = l.text; }
  }

  // Also the brightest pixel anywhere in the panel — a bright sun flare outside
  // any line of text today is still a bright flare the moment the copy changes.
  let bright = 0;
  for (let y = 0; y < info.height; y += 2)
    for (let x = 0; x < info.width; x += 3) {
      const [r, g, b] = px(x, y);
      const L = lum(r, g, b);
      if (L > bright) bright = L;
    }

  await sharp(buf).toFile(`scratchpad/timer-${label}.png`);
  console.log(`\n== ${label} (${file || 'CURRENT'}) ==`);
  for (const r of rows) console.log('  ' + String(r.contrast).padStart(6) + ':1  ' + r.text);
  console.log(`  worst ${Math.round(worst * 100) / 100}:1 on "${worstText}"   brightest pixel ${1.05 / (bright + 0.05) < 4.5 ? 'HOT' : 'ok'} (${Math.round(100 / (1.05 / (bright + 0.05))) / 100} => ${Math.round((1.05 / (bright + 0.05)) * 100) / 100}:1)`);
  return { label, file, worst: Math.round(worst * 100) / 100, bright: Math.round((1.05 / (bright + 0.05)) * 100) / 100 };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const out = [];
  for (const [file, label] of [[null, 'current'], ['_cand-lakeL-dim.webp', 'lakeL-dim'], ['_cand-lakeL-lit.webp', 'lakeL-lit'], ['_cand-lakeR-dim.webp', 'lakeR-dim'], ['_cand-lakeR-lit.webp', 'lakeR-lit']]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.setItem('7oh_age', '1'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.ship-countdown .ship-cd-cell, .ship-countdown', { timeout: 15000 });
    await page.waitForTimeout(900);
    out.push(await shoot(page, file, label));
    await page.close();
  }
  console.log('\nsummary (worst line contrast · brightest pixel):');
  for (const r of out) console.log(`  ${r.label.padEnd(8)} ${String(r.worst).padStart(6)}:1   ${String(r.bright).padStart(6)}:1`);
  await browser.close();
})();
