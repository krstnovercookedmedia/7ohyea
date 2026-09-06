// Render /admin -> Products -> Edit with a stubbed catalogue, and check the
// Sale field previews the right numbers before anything is saved.
//
// The sandbox has no Supabase, so /api/admin/products would return a 500 and
// the tab would render empty. Stubbing it is the only way to see this screen
// from here; the login itself is real (ADMIN_PASSWORD is set on the server).
const { chromium } = require('playwright');
const PORT = process.env.PORT || '3115';

const PRODUCT = {
  id: 'powder-7oh-81', name: '81% pure 7OH powder', sub: 'Mid purity',
  cat: 'powder', strength: 'powder', tone: 't5', price: 13,
  count: '', mg: '', purity: '81% pure', form: 'Loose powder',
  rating: 0, reviews: 0, blurb: '', use_note: '', serving: '',
  pack_prices: { '5': 65, '10': 120, '20': 235 },
  unit: { label: 'g', per: 10 },
  active: true, sort_order: 1, sale_percent: 0,
};

const ok = (l, p, d = '') => console.log(`${p ? '  ok  ' : '  FAIL'} ${l}${d ? ' — ' + d : ''}`);

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const page = await b.newPage({ viewport: { width: 1280, height: 950 } });
  let saved = null;
  await page.route('**/api/admin/products*', async route => {
    const req = route.request();
    if (req.method() === 'PATCH' || req.method() === 'POST') {
      saved = JSON.parse(req.postData() || '{}');
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ product: PRODUCT }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products: [PRODUCT] }) });
  });

  await page.goto(`http://127.0.0.1:${PORT}/admin`, { waitUntil: 'domcontentloaded' });
  await page.fill('input[type=password]', 'testpw123');
  await page.click('form button, button:has-text("Sign in")');
  await page.waitForTimeout(2000);
  await page.evaluate(() => { location.hash = 'products'; });
  await page.waitForTimeout(1500);

  const editBtn = await page.$('text=Edit');
  if (!editBtn) { ok('found the product row', false); await b.close(); process.exit(1); }
  await editBtn.click();
  await page.waitForTimeout(800);

  const field = await page.$('input[placeholder="15"]');
  ok('the Sale field is on the editor', !!field);
  if (!field) { await b.close(); process.exit(1); }

  // A valid sale previews every tier, labelled in grams because `unit` is set.
  await field.fill('15');
  await page.waitForTimeout(400);
  const preview = (await page.textContent('body')).replace(/\s+/g, ' ');
  ok('previews 0.5 g at $65.00 -> $55.25', preview.includes('0.5 g $65.00 $55.25'),
    preview.match(/What customers will pay.{0,120}/)?.[0] || 'not found');
  ok('previews 1 g at $120.00 -> $102.00', preview.includes('1 g $120.00 $102.00'));
  ok('previews 2 g at $235.00 -> $199.75', preview.includes('2 g $235.00 $199.75'));

  // A value parseFloat would truncate must be refused, and must not preview.
  await field.fill('1.5x');
  await page.waitForTimeout(300);
  const bad = (await page.textContent('body')).replace(/\s+/g, ' ');
  ok('refuses "1.5x" with a message', /Sale must be a number/.test(bad));
  ok('shows no preview while the value is invalid', !bad.includes('What customers will pay'));

  await field.fill('100');
  await page.waitForTimeout(300);
  ok('refuses 100% and says why',
    /cannot be more than 90/.test((await page.textContent('body'))));

  // Save with a good value and check what actually goes on the wire.
  await field.fill('15');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'scratchpad/admin-sale.png' });
  const saveBtn = await page.$('button:has-text("Save")');
  if (saveBtn) { await saveBtn.click(); await page.waitForTimeout(1200); }
  ok('sends sale_percent: 15 on save', saved?.sale_percent === 15, JSON.stringify(saved?.sale_percent));

  await b.close();
})();
