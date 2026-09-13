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
        // 🔴 The X-RANGE is captured, not just the vertical band. The sweep
        // below used to run the full width of the bar at each line's height,
        // which was harmless while the bar held nothing but text — and became
        // wrong the moment a WHITE × was added at the right-hand end: it
        // sampled the glyph's own pixels and reported a confident 1.00:1 for
        // something that is not white-on-background text at all. Exactly the
        // trap verify-timer.js records for .pay-marks.
        .map(r => ({
          top: Math.round(r.top - b.top), h: Math.round(r.height),
          left: Math.round(r.left - b.left), right: Math.round(r.right - b.left),
        }));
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
    await page.addStyleTag({ content: `.site-notice-text { color: transparent !important; animation: none !important; transform: none !important; }` });

    const textRGB = info.body.match(/\d+/g).map(Number);
    const tl = lum(textRGB[0], textRGB[1], textRGB[2]);
    const sharp = require('sharp');

    // 🔴 THE PULSE MAKES A SINGLE SCREENSHOT MEANINGLESS. The ::before layer
    // darkens the ground on a 1.1s loop, so an unseeked shot catches it at
    // whatever opacity the clock happened to be at — a different answer every
    // run, and the run that matters (the lightest moment) is the one least
    // likely to be sampled. Both extremes are driven deterministically instead,
    // the same negative-delay seek verify-notice-bounce.js uses.
    //
    // The REST figure is the one that governs: the pulse only ever darkens, so
    // rest is the floor of the effect and peak is the bonus. If peak ever comes
    // back LOWER than rest, the layer has been inverted to lighten and the
    // measured 6:1 is no longer a floor at all.
    const measure = async (phase) => {
      await page.evaluate((f) => {
        const el = document.querySelector('.site-notice');
        // The animation lives on ::before, which has no element to address —
        // so seek it by re-declaring the property on the parent's own sheet.
        const s = document.createElement('style');
        s.id = 'pulse-seek';
        document.getElementById('pulse-seek')?.remove();
        const dur = 1.1;
        s.textContent = `.site-notice::before { animation-play-state: paused !important; animation-delay: ${-dur * f}s !important; }`;
        document.head.appendChild(s);
        void el.offsetHeight;
      }, phase === 'rest' ? 0 : 1);

      const shot = await page.locator('.site-notice').screenshot();
      // sharp rather than pngjs — it is already a dependency here, and raw RGB
      // out of it needs no PNG decoder of its own.
      const { data, info: meta } = await sharp(shot).raw().toBuffer({ resolveWithObject: true });
      const png = { width: meta.width, height: meta.height, channels: meta.channels, data };
      const scale = png.width / info.bar.w;

      let worst = Infinity, worstAt = null;
      for (const line of info.lines) {
        for (let dy = 2; dy < line.h - 2; dy += 2) {
          const y = Math.round((line.top + dy) * scale);
          if (y < 0 || y >= png.height) continue;
          // Inset by 2 CSS px either side: a glyph's own antialiased edge is
          // neither text nor ground, and sampling it reports a ratio that
          // describes the blend rather than the readability.
          const x0 = Math.max(0, Math.round((line.left + 2) * scale));
          const x1 = Math.min(png.width, Math.round((line.right - 2) * scale));
          for (let x = x0; x < x1; x += 3) {
            const i = (png.width * y + x) * png.channels;
            const r = ratio(tl, lum(png.data[i], png.data[i + 1], png.data[i + 2]));
            if (r < worst) { worst = r; worstAt = `${Math.round(x / scale)},${line.top + dy}`; }
          }
        }
      }
      return { worst, worstAt };
    };

    const rest = await measure('rest');
    const peak = await measure('peak');
    console.log(
      `${String(w).padStart(4)}px  bar ${String(info.bar.h).padStart(3)}px  ${info.lines.length} line(s)` +
      `  text ${info.body}  on ${info.ground}` +
      `  rest ${rest.worst.toFixed(2)}:1 @${rest.worstAt}` +
      `  pulse-peak ${peak.worst.toFixed(2)}:1` +
      `  ${rest.worst >= 4.5 ? '✓ AA' : rest.worst >= 3 ? '△ large-text only' : '✗ FAILS'}` +
      `  ${peak.worst >= rest.worst ? '✓ pulse darkens' : '✗ PULSE LIGHTENS — rest is no longer the floor'}`,
    );
    await page.close();
  }
  await browser.close();
})();
