const { chromium } = require('playwright');
const PORT = process.env.PORT || 3199;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width: 390, height: 800 } });
  await page.addInitScript(() => { try { localStorage.setItem('7oh_age','1'); } catch {} });
  await page.goto(`http://localhost:${PORT}/product/mojito-15`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.buy-row', { timeout: 20000 });
  await page.evaluate(() => window.scrollTo(0, 2000));
  await page.waitForTimeout(700);
  const dump = async (tag) => console.log(tag, await page.evaluate(() => {
    const b = document.querySelector('.sticky-buy-add');
    return {
      html: b.innerHTML.slice(0, 160),
      kids: [...b.children].map(c => `${c.tagName}.${c.className} w=${Math.round(c.getBoundingClientRect().width)} pos=${getComputedStyle(c).position}`),
      overflow: getComputedStyle(b).overflow,
      scrollW: b.scrollWidth, clientW: b.clientWidth,
    };
  }));
  await dump('resting:');
  await page.locator('.sticky-buy-add').click();
  await page.waitForTimeout(300);
  await dump('tapped: ');
  await page.waitForTimeout(1600);
  await dump('settled:');
  await page.screenshot({ path: 'scratchpad/buybar-after-tap.png', clip: { x: 0, y: 800-130, width: 390, height: 130 } });
  await b.close();
})();
