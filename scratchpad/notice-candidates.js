// Compare candidate wordings for the notice bar in ONE page load.
// Same trick as timer-candidates.js: swap the text into the real element so
// every candidate is measured against the real font, padding and button width.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3000;
const EXEC = process.env.PW_CHROMIUM_PATH || undefined;

const CANDIDATES = [
  ['current', 'Prices are lower than they were.', 'Tax is now added at checkout instead, so your total works out about the same.'],
  ['A', 'Prices are lower than before.', 'Tax is now added at checkout, so your total lands about the same.'],
  ['B', 'Prices are lower.', 'Tax is now added at checkout — your total lands about the same.'],
  ['C', 'Prices are lower.', 'Tax is added at checkout, so totals land about the same.'],
  ['D', 'Prices have come down.', 'Tax is added at checkout — your total is about what it was.'],
];

(async () => {
  const browser = await chromium.launch({ executablePath: EXEC });
  for (const width of [320, 360, 390]) {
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
      out.push(`${name} ${String(r.h).padStart(3)}px/${r.lines}L`);
    }
    console.log(`${String(width).padStart(4)}px  ${out.join('   ')}`);
    await page.close();
  }
  await browser.close();
})();
