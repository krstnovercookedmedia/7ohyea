// Drives /admin → Reports → "By product" with the API stubbed (no Supabase here).
//
// What it proves, none of which a unit test can see:
//   · a live product that sold NOTHING is on screen (the discontinue list)
//   · a powder reads in grams and a tablet in tablets, in the same column
//   · the sort buttons actually reorder the rows
//   · the table becomes readable cards on a phone instead of a sideways
//     scroller — it rides `.admin-table`, and that was an assumption until here
//
// 🔴 It STUBS the payload, and has to. With no database an unstubbed run
// renders an empty Reports tab and every assertion below passes vacuously —
// the trap `verify-admin-mobile.js` already records.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;

const BY_PRODUCT = [
  { id: 'powder-7oh-81', name: '81% 7OH Powder', active: true, revenue: 3000, units: 50, unitLabel: 'g', orders: 4, buyers: 3, repeatBuyers: 2 },
  { id: 'cherry-30', name: '30 mg Tablet — Cherry', active: true, revenue: 900, units: 200, unitLabel: 'units', orders: 9, buyers: 8, repeatBuyers: 1 },
  { id: 'lime-30', name: '30 mg Tablet — Lime', active: false, revenue: 120, units: 24, unitLabel: 'units', orders: 2, buyers: 2, repeatBuyers: 0 },
  // The row the whole table exists for.
  { id: 'mojito-15', name: '15 mg Tablet — Mojito', active: true, revenue: 0, units: 0, unitLabel: 'units', orders: 0, buyers: 0, repeatBuyers: 0 },
];
const REPORT = {
  period: 'day', costsSet: true, custom: false,
  series: [{ key: '2026-09-24', label: 'Sep 24', revenue: 4020, profit: 1800, orders: 15 }],
  bySource: [], byPlace: [], byProduct: BY_PRODUCT,
  rangeTotal: { revenue: 4020, profit: 1800, orders: 15 },
  today: { revenue: 400, profit: 180, orders: 2 },
  week: { revenue: 4020, profit: 1800, orders: 15 },
  month: { revenue: 4020, profit: 1800, orders: 15 },
};

const rowsOnScreen = page => page.locator('.admin-table-row').evaluateAll(els =>
  els.map(e => ({
    text: e.innerText.replace(/\s+/g, ' ').trim(),
    opacity: Number(getComputedStyle(e).opacity),
    width: e.getBoundingClientRect().width,
    // ⚠️ `display`, NOT `gridTemplateColumns`. That property still computes to
    // the declared track list on an element the phone rule has switched to
    // `display: block`, so reading it reports "still a 5-column grid" against a
    // perfectly correct card layout — a check that fails on working code.
    display: getComputedStyle(e).display,
    // ⚠️ The phone labels are `::before` content and are NOT in innerText, so
    // the obvious text assertion fails the same way. Read the pseudo-element.
    labels: [...e.querySelectorAll('[data-l]')]
      .map(c => getComputedStyle(c, '::before').content)
      .filter(v => v && v !== 'none'),
  })));

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width: 1280, height: 1000 } });
  // Catch-all FIRST — Playwright tries the last-registered handler first, so
  // registering it after /reports would swallow the stub and render an empty tab.
  await page.route('**/api/admin/**', r => r.fulfill({ json: {} }));
  await page.route('**/api/admin/reports*', r => r.fulfill({ json: REPORT }));
  await page.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '1');
    sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['overview', 'reports']));
  });
  await page.goto(`http://localhost:${PORT}/admin#reports`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=By product', { timeout: 15000 });

  const fail = [];
  const check = (ok, msg) => { console.log(`${ok ? '✅' : '❌'} ${msg}`); if (!ok) fail.push(msg); };

  // ── desktop ───────────────────────────────────────────────────────────────
  let rows = await rowsOnScreen(page);
  check(rows.length === 4, `4 product rows rendered (got ${rows.length})`);
  // Stated so the phone assertion below means something: if the rows were
  // never a grid, "they stack" would pass for the wrong reason.
  check(rows.every(r => r.display === 'grid'), `rows are a grid on desktop (${rows[0].display})`);

  const mojito = rows.find(r => r.text.includes('Mojito'));
  check(!!mojito, 'the product that sold NOTHING is on screen');
  check(mojito && mojito.opacity < 1, `the zero row is dimmed, not hidden (opacity ${mojito && mojito.opacity})`);

  const powder = rows.find(r => r.text.includes('Powder'));
  const cherry = rows.find(r => r.text.includes('Cherry'));
  check(powder && /50 g/.test(powder.text), `powder reads in grams: ${powder && powder.text.slice(0, 60)}`);
  check(cherry && /200 units/.test(cherry.text), `tablet reads in units: ${cherry && cherry.text.slice(0, 60)}`);
  check(cherry && /1 of 8 \(13%\)/.test(cherry.text), 'repeat buyers render as N of M (%)');
  check(rows.some(r => r.text.includes('Lime') && /retired/.test(r.text)), 'a retired SKU is marked');

  const header = await page.locator('text=live product sold nothing, text=live products sold nothing').first().innerText().catch(() => '');
  const caption = await page.locator('.card', { hasText: 'By product' }).first().innerText();
  check(/3 of 4 products sold/.test(caption), 'caption counts how many sold');
  check(/1 live product sold nothing/.test(caption), `caption names the idle count${header ? '' : ''}`);

  // ── sorting ───────────────────────────────────────────────────────────────
  // 🔴 Scoped to the card, not the page. The admin SIDEBAR has an "Orders"
  // tab, so a bare `button` lookup clicks that instead and navigates out of
  // Reports — after which there are no rows at all and the next assertion dies
  // on `undefined`, which reads as the table being broken rather than the
  // locator being wrong. "Units" happens not to collide, which is exactly why
  // this passed for one button and not the next.
  const card = page.locator('.card', { hasText: 'By product' }).first();
  const sortBy = async label => { await card.locator('button', { hasText: new RegExp(`^${label}$`) }).click(); await page.waitForTimeout(120); };

  check(/Powder/.test(rows[0].text), 'default sort is revenue, best first');
  await sortBy('Units');
  rows = await rowsOnScreen(page);
  check(/Cherry/.test(rows[0].text), `sorting by Units reorders (top is ${rows[0].text.slice(0, 24)})`);
  await sortBy('Orders');
  rows = await rowsOnScreen(page);
  check(rows.length === 4 && /Cherry/.test(rows[0].text), 'sorting by Orders reorders, still on Reports');
  await sortBy('Repeat rate');
  rows = await rowsOnScreen(page);
  check(/Powder/.test(rows[0].text), 'sorting by Repeat rate reorders');
  await sortBy('Revenue');

  // ── phone ─────────────────────────────────────────────────────────────────
  // 🔴 The table rides `.admin-table`, so it should turn into labelled cards
  // below 760px. That was an assumption until this ran.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForTimeout(300);
  rows = await rowsOnScreen(page);
  const widest = Math.max(...rows.map(r => r.width));
  check(widest <= 390, `no row wider than the screen on a phone (widest ${Math.round(widest)}px)`);
  check(rows.every(r => r.display === 'block'), `rows stack into cards on a phone (${rows[0].display})`);
  check(rows[0].labels.some(l => /Revenue/.test(l)) && rows[0].labels.some(l => /Repeat buyers/.test(l)),
    `each cell carries its own label on a phone (${rows[0].labels.join(' · ')})`);

  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll('.admin-table-row *')]
      .filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).length);
  check(overflow === 0, `nothing painted past the right edge (${overflow} elements)`);

  await b.close();
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall good');
  process.exit(fail.length ? 1 : 0);
})();
