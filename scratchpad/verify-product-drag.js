// Products tab: dragging a row to reorder the shop.
//
// Native HTML5 drag-and-drop cannot be driven by mouse.move() in Chromium's
// CDP — the browser never synthesises the dragstart. So this drives the real
// DOM events instead, with a shared DataTransfer, which is what React's
// handlers actually read. The thing being proven is the wiring and the
// arithmetic (does the row land where the indicator was drawn), not the
// browser's own drag implementation.
const { chromium } = require('playwright');

const BASE = process.env.BASE || `http://localhost:${process.env.PORT || '3162'}`;
const PW = process.env.ADMIN_PW || 'testpw123';

const CATALOGUE = [
  { id: 'grape-15', name: '15 mg 7OH Tablet - Grape', sub: 'Entry strength', price: 3.5, cat: 'tab7oh', strength: 's15', active: true, sort_order: 0, sale_percent: 0 },
  { id: 'pineapple-15', name: '15 mg 7OH Tablet - Pineapple', sub: 'Entry strength', price: 3.5, cat: 'tab7oh', strength: 's15', active: true, sort_order: 0, sale_percent: 0 },
  { id: 'blue-razz-30', name: '30 mg 7OH Tablet - Blue Raspberry', sub: 'Mid strength', price: 6, cat: 'tab7oh', strength: 's30', active: true, sort_order: 0, sale_percent: 0 },
  { id: 'cherry-30', name: '30 mg 7OH Tablet - Cherry', sub: 'Mid strength', price: 6, cat: 'tab7oh', strength: 's30', active: true, sort_order: 0, sale_percent: 0 },
  { id: 'mango-50', name: '50 mg 7OH Tablet - Mango', sub: 'High strength', price: 9, cat: 'tab7oh', strength: 's50', active: true, sort_order: 0, sale_percent: 0 },
];

// Drives dragstart → dragover → drop → dragend on the real elements. `where` is
// 'top' or 'bottom' — which half of the target row the pointer is over, since
// that is the whole difference between dropping above it and below it.
const DRAG = ({ fromIdx, toIdx, where }) => {
  const rows = [...document.querySelectorAll('.admin-prod-row')];
  const from = rows[fromIdx], to = rows[toIdx];
  const grip = from.querySelector('.admin-prod-grip');
  const dt = new DataTransfer();
  const fire = (el, type, extra = {}) => {
    const r = el.getBoundingClientRect();
    const ev = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, ...extra });
    el.dispatchEvent(ev);
    return ev;
  };
  grip.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  return new Promise(res => setTimeout(() => {
    fire(from, 'dragstart');
    setTimeout(() => {
      const r = to.getBoundingClientRect();
      const y = where === 'top' ? r.top + r.height * 0.25 : r.top + r.height * 0.75;
      const over = fire(to, 'dragover', { clientY: y });
      setTimeout(() => {
        const indicated = [...document.querySelectorAll('.admin-prod-row')]
          .map((el, i) => ({ i, before: el.classList.contains('drop-before'), after: el.classList.contains('drop-after') }))
          .filter(x => x.before || x.after);
        fire(to, 'drop', { clientY: y });
        fire(from, 'dragend');
        res({ droppable: over.defaultPrevented, indicated });
      }, 60);
    }, 30);
  }, 30));
};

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

  const names = () => page.$$eval('.admin-prod-name', els => els.map(e => e.textContent.trim().split(' - ')[1] || e.textContent.trim()));
  const say = (label, v) => console.log(`  ${v ? 'PASS  ' : 'FAIL  '}${label}`);

  console.log('\n== start ==');
  console.log('  ', (await names()).join(' · '));
  const grips = await page.$$eval('.admin-prod-grip', els => els.length);
  say(`a grip on every row (${grips})`, grips === CATALOGUE.length);
  say('rows are NOT draggable at rest', await page.$$eval('.admin-prod-row', els => els.every(e => e.draggable === false)));

  // ── drag the last row to the very top ────────────────────────────────────
  const before = await names();
  let r = await page.evaluate(DRAG, { fromIdx: 4, toIdx: 0, where: 'top' });
  await page.waitForTimeout(900);
  let after = await names();
  console.log('\n== drag row 5 above row 1 ==');
  console.log('  before:', before.join(' · '));
  console.log('  after: ', after.join(' · '));
  say('dragover made the row a drop target', r.droppable);
  say('indicator drawn above row 1 only', r.indicated.length === 1 && r.indicated[0].i === 0 && r.indicated[0].before);
  say('the dragged row is now first', after[0] === before[4]);
  say('the others kept their relative order', after.slice(1).join() === before.slice(0, 4).join());
  say('one request carrying every product', reorders.length === 1 && reorders[0].length === CATALOGUE.length);

  // ── downwards, which is where the gap→index off-by-one lives ─────────────
  const b2 = await names();
  r = await page.evaluate(DRAG, { fromIdx: 0, toIdx: 3, where: 'bottom' });
  await page.waitForTimeout(900);
  const a2 = await names();
  console.log('\n== drag row 1 below row 4 (the off-by-one case) ==');
  console.log('  before:', b2.join(' · '));
  console.log('  after: ', a2.join(' · '));
  say('landed in position 4, where the line was drawn', a2[3] === b2[0]);
  say('and not one short of it', a2[2] !== b2[0]);

  // ── a drop that changes nothing draws no line and sends nothing ──────────
  const n = reorders.length;
  r = await page.evaluate(DRAG, { fromIdx: 1, toIdx: 1, where: 'top' });
  await page.waitForTimeout(700);
  console.log('\n== dropping a row on itself ==');
  say('no indicator drawn', r.indicated.length === 0);
  say('no write sent', reorders.length === n);

  // ── filtered: the hidden rows must not move ─────────────────────────────
  await page.selectOption('select:has(option[value="s15"])', 's15').catch(() => {});
  await page.waitForTimeout(500);
  const shown = await names();
  console.log('\n== filtered to 15 mg ==');
  console.log('  shown:', shown.join(' · '));
  const globalBefore = catalogue.map(p => p.id);
  await page.evaluate(DRAG, { fromIdx: 1, toIdx: 0, where: 'top' });
  await page.waitForTimeout(900);
  const globalAfter = catalogue.map(p => p.id);
  console.log('  global before:', globalBefore.join(' · '));
  console.log('  global after: ', globalAfter.join(' · '));
  const hidden = globalBefore.filter(id => !shown.some(s => id.includes(s.toLowerCase().split(' ')[0])));
  say('the two visible rows swapped', (await names())[0] === shown[1]);
  const movedIds = globalBefore.filter((id, i) => globalAfter[i] !== id);
  say(`only the visible rows changed slot (${movedIds.join(', ') || 'none'})`,
    movedIds.every(id => ['grape-15', 'pineapple-15'].includes(id)));
  say('the write still carried every product', reorders[reorders.length - 1].length === CATALOGUE.length);

  // ── no dragging under a price sort ───────────────────────────────────────
  await page.selectOption('select:has(option[value="s15"])', 'all').catch(() => {});
  await page.waitForTimeout(300);
  await page.selectOption('select:has(option[value="phigh"])', 'phigh');
  await page.waitForTimeout(500);
  console.log('\n== under "Price: high→low" ==');
  say('no grips', await page.$$eval('.admin-prod-grip', e => e.length) === 0);
  say('no arrows', await page.$$eval('.admin-prod-row button[aria-label^="Move"]', e => e.length) === 0);

  // ── the handle is gone on a phone, the arrows are not ────────────────────
  await page.selectOption('select:has(option[value="phigh"])', 'default');
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const phone = await page.evaluate(() => {
    const grip = document.querySelector('.admin-prod-grip');
    const card = document.querySelector('.card').getBoundingClientRect();
    const overflow = [...document.querySelectorAll('.admin-prod-row *')]
      .filter(e => e.getBoundingClientRect().right > card.right + 0.5).length;
    return {
      gripHidden: grip ? getComputedStyle(grip).display === 'none' : false,
      arrows: document.querySelectorAll('.admin-prod-row button[aria-label^="Move"]').length,
      overflow,
    };
  });
  console.log('\n== 390px ==');
  say('the drag handle is hidden', phone.gripHidden);
  say(`the arrows are still there (${phone.arrows})`, phone.arrows > 0);
  say(`nothing overflows the card (${phone.overflow})`, phone.overflow === 0);
  await page.screenshot({ path: 'scratchpad/product-drag-390.png', fullPage: false });

  console.log('\npage errors:', errors.length ? errors : 'none');
  await browser.close();
})();
