// Compare candidate wordings for the notice bar in ONE page load.
// Same trick as timer-candidates.js: swap the text into the real element so
// every candidate is measured against the real font, padding and button width.
//
// ⚠️ The font size changes at 360 (12.5px below, 13px at and above) and the
// layout changes at 769, so a candidate that fits at 390 says nothing about 320.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3000;
const EXEC = process.env.PW_CHROMIUM_PATH || undefined;

const CANDIDATES = [
  ['shipped ', 'Prices are lower.', 'Tax is now added at checkout — your total lands about the same.'],
  ['asked   ', 'Prices are lower.', 'Tax is now added at checkout — your total lands about the same as before.'],
  // "now" stops earning its place once "as before" is on the line: both say
  // that something CHANGED, and "as before" says it more directly.
  ['no-now  ', 'Prices are lower.', 'Tax is added at checkout — your total lands about the same as before.'],
  ['tighter ', 'Prices are lower.', 'Tax is added at checkout — your total is about the same as before.'],
];

(async () => {
  const browser = await chromium.launch({ executablePath: EXEC });
  for (const width of [320, 360, 390, 412, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.site-notice', { timeout: 10000 });
    const out = [];
    for (const [name, lead, detail] of CANDIDATES) {
      const r = await page.evaluate(([lead, detail]) => {
        const p = document.querySelector('.site-notice-text');
        p.innerHTML = `<strong>${lead}</strong> ${detail}`;
        const bar = document.querySelector('.site-notice');
        const lh = parseFloat(getComputedStyle(p).lineHeight);
        return { h: Math.round(bar.getBoundingClientRect().height), lines: Math.round(p.getBoundingClientRect().height / lh) };
      }, [lead, detail]);
      out.push(`${name.trim()} ${String(r.h).padStart(3)}px/${r.lines}L`);
    }
    console.log(`${String(width).padStart(4)}px  ${out.join('   ')}`);
    await page.close();
  }
  await browser.close();
})();
