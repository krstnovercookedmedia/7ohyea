// The red header line on the hero dispatch panel: is it legible against the
// photograph, and which treatment does it best?
//
// Client, 2026-09-10: "maybe just put a strip of gray background behind the red
// text at the top so it stands out a little more, or like a shadow behind text,
// whatever looks better". This measures rather than eyeballs it — the panel's
// ground is a photograph, so the answer depends on where a word lands.
//
//   npm run build && npx next start -p 3171 &
//   PW_CHROMIUM_PATH=... PORT=3171 node scratchpad/timer-head-candidates.js
//
// 🔴 RESTART the server after writing anything to public/. `next start`
// snapshots that directory at boot, so a crop written afterwards 404s while the
// page renders perfectly — the CSS falls back to the flat tint and every
// candidate then measures IDENTICALLY. Treat identical numbers across different
// inputs as a broken harness, not a finding. (Bit us on the crop sweep.)
//
// ⚠️ It measures RED on background, not white — this line is the one piece of
// copy in the panel that is not white, and white-on-background (verify-timer.js)
// says nothing about it. Run both.
const { chromium } = require('playwright');
const sharp = require('sharp');

const PORT = process.env.PORT || '3171';
const RED = [223, 65, 63]; // --forest / RED_ON_DARK

const lum = ([r, g, b]) => {
  const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// Each candidate is a stylesheet applied over the shipped CSS. `off` is the
// baseline: the strip is what ships, so the baseline has to remove it.
const STRIP = a => `.ship-countdown-head{background:rgba(16,16,19,${a})!important}`;
const CANDIDATES = [
  { key: 'bare', css: '.ship-countdown-head{background:transparent!important;margin:0 0 12px!important;padding:0!important}' },
  { key: 'shadow only', css: '.ship-countdown-head{background:transparent!important;margin:0 0 12px!important;padding:0!important}'
      + '.ship-countdown-label{text-shadow:0 1px 3px rgba(0,0,0,.85),0 0 10px rgba(0,0,0,.6)!important}' },
  { key: 'strip .58', css: STRIP('.58') },
  { key: 'strip .72', css: STRIP('.72') },
  { key: 'strip .82', css: STRIP('.82') },
  { key: 'strip .90', css: STRIP('.90') },
  { key: 'strip 1',   css: STRIP('1') },
  { key: 'forest-deep', css: '.ship-countdown-head{background:var(--forest-deep)!important}' },
  { key: 'forest-darker', css: '.ship-countdown-head{background:var(--forest-darker)!important}' },
];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const results = [];

  for (const cand of CANDIDATES) {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });
    await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ship-countdown-label', { timeout: 20000 });
    await page.waitForFunction(src => new Promise(res => {
      const i = new Image(); i.onload = () => res(true); i.onerror = () => res(false); i.src = src;
    }), '/photos/timer-bc-dark.webp', { timeout: 15000 });
    if (cand.css) await page.addStyleTag({ content: cand.css });
    await page.waitForTimeout(400);

    const state = await page.evaluate(() =>
      /ships today/i.test(document.querySelector('.ship-countdown')?.textContent || '')
        ? 'ships today' : 'next dispatch');

    // Keep a real screenshot per candidate — the numbers say legible, they do
    // not say which one looks like it belongs on the page.
    await page.locator('.ship-countdown').first()
      .screenshot({ path: `scratchpad/head-${cand.key.replace('+', '-')}.png` });

    // Where the red line sits, in panel-relative CSS pixels.
    const box = await page.evaluate(() => {
      const panel = document.querySelector('.ship-countdown');
      const el = document.querySelector('.ship-countdown-label');
      const p = panel.getBoundingClientRect(); const r = el.getBoundingClientRect();
      return { x: r.left - p.left, y: r.top - p.top, w: r.width, h: r.height };
    });

    // Hide the copy so the screenshot is the ground the red sits on. The strip,
    // being a background, survives this — which is the whole point of it.
    await page.addStyleTag({ content: '.ship-countdown *{color:transparent!important;text-shadow:none!important}' });
    await page.waitForTimeout(150);
    const panel = page.locator('.ship-countdown').first();
    const shot = await panel.screenshot();
    const { data, info } = await sharp(shot).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const scale = info.width / (await panel.boundingBox()).width;
    const px = (x, y) => {
      const X = Math.max(0, Math.min(info.width - 1, Math.round(x * scale)));
      const Y = Math.max(0, Math.min(info.height - 1, Math.round(y * scale)));
      const i = (Y * info.width + X) * info.channels;
      return [data[i], data[i + 1], data[i + 2]];
    };

    // Worst point under the line, not the average — an average hides a bright
    // patch of sky sitting under two words, which is exactly the failure.
    let low = Infinity, at = null;
    for (let fy = 0.15; fy <= 0.85; fy += 0.1) {
      for (let fx = 0.01; fx <= 0.99; fx += 0.02) {
        const c = px(box.x + box.w * fx, box.y + box.h * fy);
        const r = ratio(RED, c);
        if (r < low) { low = r; at = c; }
      }
    }
    results.push({ key: cand.key, low, at, state });
    await page.close();
  }

  console.log(`\nred #df413f on its own background, worst point under the line (390px, ${results[0].state})\n`);
  for (const r of results) {
    const flag = r.low >= 4.5 ? 'AA   ' : r.low >= 3 ? 'large' : 'FAIL ';
    console.log(`  ${flag} ${r.low.toFixed(2)}:1   rgb(${r.at.join(',')})   ${r.key}`);
  }
  console.log('\nAA floor for this line: 4.5:1 (15px, so normal text — not large).');
  await browser.close();
})();
