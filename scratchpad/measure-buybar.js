// Measures the mobile sticky buy bar on a product page with a LONG name — the
// one Kristine photographed, "15 mg 7OH Tablet - Mojito (Mint/Lime)", where
// "Add to cart" renders as "Add to car".
//
// ⚠️ `.btn` is `white-space: nowrap` and `.btn-primary` is `overflow: hidden`,
// so a label too wide for its button is CLIPPED rather than wrapped — the page
// reports no overflow and looks fine to any geometry-only check. The number
// that matters is the button's scrollWidth against its clientWidth.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3155;
const WIDTHS = [320, 360, 390, 412];

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  for (const w of WIDTHS) {
    const page = await b.newPage({ viewport: { width: w, height: 800 } });
    await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
    await page.goto(`http://localhost:${PORT}/product/mojito-15`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.buy-row', { timeout: 20000 });
    // The bar only shows once the inline buy row is off screen.
    await page.evaluate(() => window.scrollTo(0, 2000));
    await page.waitForTimeout(700);

    const m = await page.evaluate(() => {
      const bar = document.querySelector('.sticky-buy-inner');
      if (!bar) return null;
      const btn = bar.querySelector('button.btn-primary');
      // ⚠️ The TEXT node, not its wrapper. `div > div` matched the wrapper,
      // which sets no overflow — so scrollWidth === clientWidth and it always
      // reported "not clipped", whatever the name was doing.
      const name = bar.querySelector('.sticky-buy-name > div');
      const qty = bar.querySelector('.sticky-buy-qty');
      const r = (e) => e ? e.getBoundingClientRect() : null;
      return {
        shown: getComputedStyle(document.querySelector('.sticky-buy')).visibility,
        barW: Math.round(r(bar).width),
        nameW: Math.round(r(name).width),
        nameText: name.textContent,
        nameClipped: name.scrollWidth > name.clientWidth + 1,
        qtyW: Math.round(r(qty).width),
        btnW: Math.round(r(btn).width),
        // 🔴 The TEXT's own width, via a Range — NOT `btn.scrollWidth`.
        // `.btn-primary::after` is a decorative shine that sweeps to
        // `left: 135%` on hover, so once the button has been hovered or
        // clicked its scrollWidth is inflated by the pseudo-element (measured:
        // 125 -> 234 with the label unchanged) while `overflow: hidden` keeps
        // it invisible. A scrollWidth test therefore reports CLIPPED on a
        // button that is perfectly fine.
        btnNeeds: (() => {
          const range = document.createRange();
          range.selectNodeContents(btn);
          const cs = getComputedStyle(btn);
          return Math.ceil(range.getBoundingClientRect().width
            + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight));
        })(),
        btnRight: Math.round(r(btn).right),
        btnClipped: false,
        label: btn.textContent.trim(),
        viewport: window.innerWidth,
      };
    });
    if (!m) { console.log(`${w}: bar not found`); await page.close(); continue; }
    console.log(
      `${String(w).padStart(4)}  bar ${m.barW}  name ${m.nameW}${m.nameClipped ? ' (ellipsised)' : ' (FULL)'}` +
      `  qty ${m.qtyW}  button ${m.btnW} needs ${m.btnNeeds}` +
      `${m.btnNeeds > m.btnW + 1 ? '  ← CLIPPED' : ''}  right edge ${m.btnRight}/${m.viewport}` +
      `${m.btnRight > m.viewport ? ' ← OFF SCREEN' : ''}`);
    await page.screenshot({ path: `scratchpad/buybar-${w}.png`, clip: { x: 0, y: 800 - 130, width: w, height: 130 } });
    await page.close();
  }
  await b.close();
})();
