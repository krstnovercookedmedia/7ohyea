// Is the notice bar's white text actually readable on its red ground?
//
// 🔴 The whole reason the bar is --forest-text (#bf2220) and not the logo red
// is a contrast figure, so that figure has to be MEASURED rather than computed
// on paper. White on the logo red is 4.23:1 — recorded in brand.ts as fine for
// buttons and large type and NOT for body text, which is what this bar is.
//
// Method is the one verify-newsletter.js uses: hide the text, screenshot the
// bar, and read the real background pixels under each line. That catches a
// gradient, a translucent layer or an inherited colour that arithmetic on the
// token's hex would miss entirely.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3000;
const EXEC = process.env.PW_CHROMIUM_PATH || undefined;

const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

(async () => {
  const browser = await chromium.launch({ executablePath: EXEC });
  for (const w of [320, 390, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width: w, height: 844 } });
    await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.site-notice', { timeout: 10000 });

    // Line boxes first, while the text is still painted — and the text colours,
    // since "white" is an assumption until it is read off the element.
    const info = await page.evaluate(() => {
      const p = document.querySelector('.site-notice-text');
      const bar = document.querySelector('.site-notice');
      const b = bar.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(p);
      const lines = [...range.getClientRects()]
        .filter(r => r.height > 4)
        .map(r => ({ top: Math.round(r.top - b.top), h: Math.round(r.height) }));
      const strong = p.querySelector('strong');
      return {
        bar: { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) },
        lines,
        body: getComputedStyle(p).color,
        lead: strong ? getComputedStyle(strong).color : null,
        ground: getComputedStyle(bar).backgroundColor,
      };
    });

    // Now hide the glyphs and photograph the ground they sat on. The bounce is
    // paused at centre so the strip measured is the strip the words occupy.
    await page.addStyleTag({ content: `.site-notice-text, .site-notice-x { color: transparent !important; animation: none !important; transform: none !important; }` });
    const shot = await page.locator('.site-notice').screenshot();
    // sharp rather than pngjs — it is already a dependency here, and raw RGB
    // out of it needs no PNG decoder of its own.
    const sharp = require('sharp');
    const { data, info: meta } = await sharp(shot).raw().toBuffer({ resolveWithObject: true });
    const png = { width: meta.width, height: meta.height, channels: meta.channels, data };
    const scale = png.width / info.bar.w;

    const textRGB = info.body.match(/\d+/g).map(Number);
    const tl = lum(textRGB[0], textRGB[1], textRGB[2]);

    let worst = Infinity, worstAt = null;
    for (const line of info.lines) {
      for (let dy = 2; dy < line.h - 2; dy += 2) {
        const y = Math.round((line.top + dy) * scale);
        if (y < 0 || y >= png.height) continue;
        for (let x = 4; x < png.width - 4; x += 3) {
          const i = (png.width * y + x) * png.channels;
          const r = ratio(tl, lum(png.data[i], png.data[i + 1], png.data[i + 2]));
          if (r < worst) { worst = r; worstAt = `${Math.round(x / scale)},${line.top + dy}`; }
        }
      }
    }
    console.log(
      `${String(w).padStart(4)}px  bar ${String(info.bar.h).padStart(3)}px  ${info.lines.length} line(s)` +
      `  text ${info.body}  on ${info.ground}` +
      `  worst ${worst.toFixed(2)}:1 @${worstAt}` +
      `  ${worst >= 4.5 ? '✓ AA' : worst >= 3 ? '△ large-text only' : '✗ FAILS'}`,
    );
    await page.close();
  }
  await browser.close();
})();
