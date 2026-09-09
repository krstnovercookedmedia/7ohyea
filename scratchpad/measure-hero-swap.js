// Net height cost of the express-line / stats swap, measured BOTH WAYS IN ONE
// PAGE LOAD.
//
// ⚠️ Comparing against a number written down on another day is invalid here: the
// dispatch timer's own copy changes with the clock ("Order within: ships today"
// is one line, "Next dispatch: order now, ships tomorrow" is two, and the
// paragraph under it differs too), so the box is ~40px taller in the afternoon.
// That silently made a 4px improvement look like a 17px regression. Measure the
// old layout by undoing the change in the live DOM instead.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3151';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  for (const w of [430, 390, 375, 360, 320]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await p.evaluate(() => localStorage.setItem('7oh_age', '1'));
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(1600);
    const r = await p.evaluate(() => {
      const top = s => { const el = document.querySelector(s); const b = el.getBoundingClientRect(); return Math.round(b.top + window.scrollY); };
      const now = { photo: top('.hero-photo-mobile'), express: Math.round(document.querySelector('.hero-express').getBoundingClientRect().height) };
      // Undo it: hide the express line, return the stats to the flow.
      const ex = document.querySelector('.hero-row-express');
      const st = document.querySelector('.hero-stats');
      ex.style.display = 'none';
      st.style.position = 'static'; st.style.margin = '0'; st.style.padding = '0';
      const before = { photo: top('.hero-photo-mobile') };
      ex.style.display = ''; st.style.position = ''; st.style.margin = ''; st.style.padding = '';
      return { now, before };
    });
    const delta = r.now.photo - r.before.photo;
    console.log(`${w}px  photo now ${r.now.photo}  (old layout ${r.before.photo})  net ${delta > 0 ? '+' : ''}${delta}px  express row ${r.now.express}px  ${delta <= 0 ? 'OK' : 'PUSHES HER DOWN'}`);
    await ctx.close();
  }
  await b.close();
})();
