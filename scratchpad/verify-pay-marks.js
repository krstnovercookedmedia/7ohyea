// Did removing Visa + Mastercard move anything? Measured in ONE page load by
// injecting the two marks back into the live DOM and re-reading the geometry —
// no rebuild between the two readings, so nothing else can differ.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3140';

const VISA = '<svg width="31" height="20" viewBox="0 0 31 20"><rect width="31" height="20" rx="3" fill="#fff"/></svg>';
const MC   = '<svg width="31" height="20" viewBox="0 0 31 20"><rect width="31" height="20" rx="3" fill="#fff"/></svg>';

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  let fail = 0;
  const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fail++; };

  for (const w of [320, 360, 390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await p.evaluate(() => localStorage.setItem('7oh_age', '1'));
    await p.reload({ waitUntil: 'load' });
    await p.waitForSelector('.pay-marks', { timeout: 15000 });
    await p.waitForTimeout(600);

    const r = await p.evaluate(({ visa, mc }) => {
      const read = () => {
        const row = document.querySelector('.pay-marks');
        const rr = row.getBoundingClientRect();
        const box = document.querySelector('.ship-countdown').getBoundingClientRect();
        const photo = document.querySelector('.hero-photo-mobile');
        return {
          rowH: Math.round(rr.height), rowW: Math.round(rr.width),
          kids: row.children.length,
          labels: [...row.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')),
          groupLabel: row.getAttribute('aria-label'),
          boxH: Math.round(box.height),
          photoTop: photo ? Math.round(photo.getBoundingClientRect().top + scrollY) : null,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      };
      const after = read();
      // put the two card marks back, at the front, exactly as they were
      const row = document.querySelector('.pay-marks');
      row.insertAdjacentHTML('afterbegin', visa + mc);
      const before = read();
      row.children[0].remove(); row.children[0].remove();
      return { after, before };
    }, { visa: VISA, mc: MC });

    console.log(`\n${w}px`);
    console.log(`  now:  row ${r.after.rowW}x${r.after.rowH}  kids ${r.after.kids}  box h${r.after.boxH}  photo@${r.after.photoTop}`);
    console.log(`  with Visa+MC re-injected: row ${r.before.rowW}x${r.before.rowH}  kids ${r.before.kids}  box h${r.before.boxH}  photo@${r.before.photoTop}`);
    ok(r.after.rowH === r.before.rowH, `row height unchanged by the removal (${r.after.rowH}px, one line either way)`);
    ok(r.after.boxH === r.before.boxH, `timer box height unchanged (${r.after.boxH}px)`);
    ok(r.after.overflow === 0, 'no horizontal overflow');
    ok(r.after.kids === 2, `exactly two marks render (got ${r.after.kids})`);
    ok(!/visa|mastercard|amex/i.test(r.after.labels.join('|')), `no card network in the marks' labels: ${r.after.labels.join(', ')}`);
    ok(!/visa|mastercard|amex/i.test(r.after.groupLabel || ''), `no card network in the group label: "${r.after.groupLabel}"`);

    // the footer's "We accept" row, on the same page
    const foot = await p.evaluate(() => {
      const h = [...document.querySelectorAll('div')].find(d => d.textContent.trim() === 'We accept');
      if (!h) return null;
      const row = h.nextElementSibling;
      return { text: row.innerText.replace(/\s+/g, ' ').trim(), svgs: row.querySelectorAll('svg').length };
    });
    ok(foot !== null, 'footer "We accept" row found');
    if (foot) {
      ok(foot.svgs === 0, `footer row draws no logo svgs (got ${foot.svgs})`);
      ok(!/visa|mastercard|amex/i.test(foot.text), `footer row names no card network: "${foot.text}"`);
      ok(/Interac/.test(foot.text) && /USDC/.test(foot.text), `footer row still names what IS taken: "${foot.text}"`);
    }
    await ctx.close();
  }
  await b.close();
  console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
  process.exit(fail ? 1 : 0);
})();
