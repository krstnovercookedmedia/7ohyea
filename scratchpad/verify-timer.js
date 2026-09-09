// Is the text on the hero dispatch panel still legible over its background photo?
//
// 🔴 Eyeballing this is exactly how the newsletter panel went wrong. A red wash
// thin enough to show the photograph measured ~2.7:1 there, and it looked fine
// on screen. So this does what verify-newsletter.js does: hides the text,
// screenshots the panel, and reads the ACTUAL background pixels under where each
// line of text falls — then computes white-on-that contrast.
//
//   npm run build
//   npx next start -p 3111 &
//   PW_CHROMIUM_PATH=... node scratchpad/verify-timer.js       # or PORT=xxxx
//
// Must be run from the repo root: node resolves `playwright` from this file's
// directory upwards, and it lives in the repo's own node_modules.
//
// ⚠️ Two traps baked in rather than left to bite:
//   1. The panel's copy CHANGES WITH THE CLOCK — "Order within: ships today" is
//      one line before the 2pm cutoff and "Next dispatch: order now, ships
//      Monday" is two after it. So the panel is ~40px taller in the afternoon
//      and figures are not comparable across runs unless you note the state.
//      This prints which state it measured.
//   2. The background photo is lazy in the sense that it is a CSS background —
//      wait for it, or the first screenshot catches the panel with only its
//      flat tint and reports contrast that production will not have.
const { chromium } = require('playwright');

const PORT = process.env.PORT || '3111';
const IMG = '/photos/timer-bc-dark.webp';

/** WCAG relative luminance from sRGB 0-255. */
const lum = ([r, g, b]) => {
  const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  let worst = Infinity;

  for (const width of [320, 360, 390, 430]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2 });
    await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ship-countdown', { timeout: 20000 });

    // The CSS background must actually be decoded before we trust a pixel.
    await page.waitForFunction(src => new Promise(res => {
      const i = new Image();
      i.onload = () => res(true); i.onerror = () => res(false);
      i.src = src;
    }), IMG, { timeout: 15000 });
    await page.waitForTimeout(600);

    // Which clock state are we measuring? The panel's height depends on it.
    const state = await page.evaluate(() =>
      /ships today/i.test(document.querySelector('.ship-countdown')?.textContent || '')
        ? 'ships today (1-line header)' : 'next dispatch (2-line header)');

    // Where does each line of text sit, in panel-relative CSS pixels?
    const boxes = await page.evaluate(() => {
      const panel = document.querySelector('.ship-countdown');
      const p = panel.getBoundingClientRect();
      const out = [];
      const walk = n => {
        // ⚠️ Skip the payment marks. Their "VISA"/"Interac" glyphs are text
        // INSIDE an SVG, coloured by `fill` rather than `color` — so the
        // transparent override below never reaches them, and the pixel sampled
        // under a white glyph is the white card body it sits on. That reported a
        // confident 1.00:1 for a graphic that is not white-on-background text at
        // all. They are brand marks with their own internal contrast, not copy.
        if (n.classList?.contains('pay-marks')) return;
        for (const c of n.childNodes) {
          if (c.nodeType === 3 && c.textContent.trim()) {
            const r = document.createRange(); r.selectNodeContents(c);
            for (const b of r.getClientRects()) {
              if (b.width > 4 && b.height > 4) {
                out.push({ t: c.textContent.trim().slice(0, 34),
                  x: b.left - p.left, y: b.top - p.top, w: b.width, h: b.height });
              }
            }
          } else if (c.nodeType === 1) walk(c);
        }
      };
      walk(panel);
      return out;
    });

    // Hide the text, so the screenshot is pure background.
    await page.addStyleTag({ content: '.ship-countdown * { color: transparent !important; }' });
    await page.waitForTimeout(150);
    const panel = await page.locator('.ship-countdown').first();
    const shot = await panel.screenshot();

    const sharp = require('sharp');
    const { data, info } = await sharp(shot).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const scale = info.width / (await panel.boundingBox()).width;
    const px = (x, y) => {
      const X = Math.max(0, Math.min(info.width - 1, Math.round(x * scale)));
      const Y = Math.max(0, Math.min(info.height - 1, Math.round(y * scale)));
      const i = (Y * info.width + X) * info.channels;
      return [data[i], data[i + 1], data[i + 2]];
    };

    console.log(`\n== ${width}px == ${state}`);
    for (const b of boxes) {
      // Sample a grid across the line's own box and keep the WORST — an average
      // hides a bright patch of sky sitting under three words.
      let low = Infinity, at = null;
      for (let fy = 0.2; fy <= 0.8; fy += 0.3) {
        for (let fx = 0.02; fx <= 0.98; fx += 0.04) {
          const c = px(b.x + b.w * fx, b.y + b.h * fy);
          const r = ratio([255, 255, 255], c);
          if (r < low) { low = r; at = c; }
        }
      }
      worst = Math.min(worst, low);
      const flag = low >= 4.5 ? 'AA  ' : low >= 3 ? 'large' : 'FAIL ';
      console.log(`   ${flag} ${low.toFixed(2)}:1  rgb(${at.join(',')})  "${b.t}"`);
    }
    await page.close();
  }

  console.log(`\nworst white-on-background anywhere in the panel: ${worst.toFixed(2)}:1`);
  console.log('AA floors: 4.5:1 normal text · 3:1 large (>=18.66px bold or 24px)');
  await browser.close();
  process.exit(worst >= 4.5 ? 0 : 1);
})();
