// Products tab: the reorder arrows and the locked product ID.
//
// No Supabase in the sandbox, so /api/admin/products is stubbed with a small
// catalogue that reproduces the live state the feature is fixing — EVERY row on
// sort_order 0, which is what "nothing could set it" leaves behind.
const { chromium } = require('playwright');

const BASE = process.env.BASE || `http://localhost:${process.env.PORT || '3151'}`;
const PW = process.env.ADMIN_PW || 'testpw123';

const CATALOGUE = [
  { id: 'grape-15', name: '15 mg 7OH Tablet - Grape', sub: 'Entry strength', price: 3.5, cat: 'tab7oh', strength: 's15', active: true, sort_order: 0, sale_percent: 0 },
  { id: 'pineapple-15', name: '15 mg 7OH Tablet - Pineapple', sub: 'Entry strength', price: 3.5, cat: 'tab7oh', strength: 's15', active: true, sort_order: 0, sale_percent: 0 },
  { id: 'blue-razz-30', name: '30 mg 7OH Tablet - Blue Raspberry', sub: 'Mid strength', price: 6, cat: 'tab7oh', strength: 's30', active: true, sort_order: 0, sale_percent: 0 },
  { id: 'cherry-30', name: '30 mg 7OH Tablet - Cherry', sub: 'Mid strength', price: 6, cat: 'tab7oh', strength: 's30', active: true, sort_order: 0, sale_percent: 0 },
];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });

  let catalogue = CATALOGUE.map(p => ({ ...p }));
  const reorders = [];
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));

  await page.route('**/api/admin/products', async route => {
    const req = route.request();
    if (req.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products: catalogue }) });
    }
    if (req.method() === 'PATCH') {
      const body = JSON.parse(req.postData() || '{}');
      if (Array.isArray(body.reorder)) {
        reorders.push(body.reorder);
        // Apply it the way the route does, so the reload reflects the write.
        catalogue = body.reorder.map((id, i) => ({ ...catalogue.find(p => p.id === id), sort_order: i }));
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, updated: body.reorder.length }) });
      }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.goto(BASE + '/admin', { waitUntil: 'load' });
  await page.waitForTimeout(600);
  const pw = await page.$('input[type=password]');
  if (pw) { await pw.fill(PW); await page.keyboard.press('Enter'); }
  await page.waitForTimeout(2000);
  await page.evaluate(() => { location.hash = 'products'; });
  await page.waitForTimeout(1200);

  const names = () => page.$$eval('.admin-prod-name', els => els.map(e => e.textContent.trim()));
  const say = (label, v) => console.log(`  ${String(v).padEnd(6)} ${label}`);

  console.log('\n== all rows tie on sort_order 0 (the live state) ==');
  const initial = await names();
  console.log('  order:', initial.map(n => n.split(' - ')[1] || n).join(' · '));

  // ── move down ────────────────────────────────────────────────────────────
  const before = await names();
  await page.$$eval('.admin-prod-row button[aria-label^="Move"]', b => b[1].click()); // first row ▼
  await page.waitForTimeout(900);
  const after = await names();
  console.log('\n== move first row DOWN ==');
  console.log('  before:', before.map(n => n.split(' - ')[1] || n).join(' · '));
  console.log('  after: ', after.map(n => n.split(' - ')[1] || n).join(' · '));
  say('swapped the first two rows', after[0] === before[1] && after[1] === before[0]);
  say('one reorder request carrying every product', reorders.length === 1 && reorders[0].length === catalogue.length);

  // ── ends are disabled ────────────────────────────────────────────────────
  const ends = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.admin-prod-row')];
    const btns = r => [...r.querySelectorAll('button[aria-label^="Move"]')];
    return {
      firstUp: btns(rows[0])[0].disabled,
      firstDown: btns(rows[0])[1].disabled,
      lastDown: btns(rows[rows.length - 1])[1].disabled,
    };
  });
  console.log('\n== bounds ==');
  say('top row cannot move up', ends.firstUp);
  say('top row can move down', !ends.firstDown);
  say('bottom row cannot move down', ends.lastDown);

  // ── filtered: swaps with the VISIBLE neighbour ───────────────────────────
  await page.selectOption('select:has(option[value="s30"])', 's30').catch(() => {});
  await page.waitForTimeout(500);
  const shown30 = await names();
  console.log('\n== filtered to 30 mg ==');
  console.log('  shown:', shown30.map(n => n.split(' - ')[1] || n).join(' · '));
  say('only the 30 mg products are listed', shown30.length === 2);
  const rq = reorders.length;
  await page.$$eval('.admin-prod-row button[aria-label^="Move"]', b => b[0].click()).catch(() => {});
  await page.waitForTimeout(900);
  say('moving the top visible row up is refused', reorders.length === rq);
  await page.$$eval('.admin-prod-row button[aria-label^="Move"]', b => b[1].click());
  await page.waitForTimeout(900);
  const after30 = await names();
  console.log('  after ▼:', after30.map(n => n.split(' - ')[1] || n).join(' · '));
  say('the two visible rows swapped', after30[0] === shown30[1]);
  say('the write still carried every product', reorders[reorders.length - 1].length === catalogue.length);

  // ── arrows hidden under a non-default sort ───────────────────────────────
  await page.selectOption('select:has(option[value="phigh"])', 'phigh');
  await page.waitForTimeout(500);
  const underPriceSort = await page.$$eval('.admin-prod-row button[aria-label^="Move"]', b => b.length);
  console.log('\n== under "Price: high→low" ==');
  say('arrows are gone', underPriceSort === 0);
  say('and it says why', (await page.textContent('body')).includes('Default order'));
  await page.selectOption('select:has(option[value="phigh"])', 'default');
  await page.waitForTimeout(400);

  // ── the product ID is locked on an existing product ──────────────────────
  await page.selectOption('select:has(option[value="s30"])', 'all').catch(() => {});
  await page.waitForTimeout(300);
  await page.$$eval('.admin-prod-actions button', b => {
    const edit = b.find(x => /edit/i.test(x.textContent));
    if (edit) edit.click();
  });
  await page.waitForTimeout(700);
  const editState = await page.evaluate(() => {
    const inputs = [...document.querySelectorAll('input')];
    const id = inputs.find(i => /^[a-z0-9-]+$/.test(i.value) && i.value.includes('-'));
    return { value: id?.value, readOnly: id?.readOnly, hint: document.body.innerText.includes("product's web address") };
  });
  console.log('\n== editing an existing product ==');
  say(`ID field shows ${editState.value}`, !!editState.value);
  say('ID is read-only', editState.readOnly === true);
  say('and explains why', editState.hint);
  await page.screenshot({ path: 'scratchpad/product-id-locked.png' });

  // ── new product: the ID must still be typeable ───────────────────────────
  await page.$$eval('button', b => { const c = b.find(x => /cancel/i.test(x.textContent)); if (c) c.click(); });
  await page.waitForTimeout(500);
  await page.$$eval('button', b => { const a = b.find(x => /add product/i.test(x.textContent)); if (a) a.click(); });
  await page.waitForTimeout(600);
  const newState = await page.evaluate(() => {
    const i = [...document.querySelectorAll('input')].find(x => x.placeholder === 'e.g. blue-razz-30');
    return { found: !!i, readOnly: i?.readOnly };
  });
  console.log('\n== adding a new product ==');
  say('ID field is present and editable', newState.found && newState.readOnly === false);

  console.log('\npage errors:', errors.length ? errors : 'none');
  await browser.close();
})();
