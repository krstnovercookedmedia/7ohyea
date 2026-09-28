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
  const w = async () => page.evaluate(() => {
    const b = document.querySelector('.sticky-buy-add');
    const cs = getComputedStyle(b);
    return { label: b.textContent.trim(), rect: +b.getBoundingClientRect().width.toFixed(2),
             scrollW: b.scrollWidth, clientW: b.clientWidth,
             pad: cs.paddingLeft + '/' + cs.paddingRight, flex: cs.flex };
  });
  console.log('resting: ', JSON.stringify(await w()));
  await page.locator('.sticky-buy-add').click();
  await page.waitForTimeout(250);
  console.log('after tap:', JSON.stringify(await w()));
  await page.waitForTimeout(1600);
  console.log('settled:  ', JSON.stringify(await w()));
  await b.close();
})();
