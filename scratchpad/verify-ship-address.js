// Drives /admin → Orders → Ship with the API stubbed (no Supabase here).
//
// What it proves, none of which a static test can:
//  1. the address editor renders in the modal, above the rates;
//  2. the province input really cannot be typed into;
//  3. the unit input stops at ClickShip's 30 characters;
//  4. the REQUEST BODY that leaves the browser carries no province;
//  5. 🔴 a saved address CLEARS the rate list — the load-bearing one, because a
//     Shippo rate id is bound to the shipment Shippo already rated, so buying
//     one quoted before the edit prints a label for the OLD address;
//  6. a refusal (a postal code from another province) keeps the form OPEN with
//     the typing intact, rather than closing as though it saved.
//
// ⚠️ The panel reads its session from sessionStorage (`adminClient.ts`), not
// localStorage — seeding the wrong store leaves you on the login screen, which
// reads exactly like the page having failed to render.
//
// ⚠️ Playwright tries the LAST-registered handler first, so the catch-all goes
// in FIRST or it swallows the specific stubs and the table renders empty.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;

const ORDER = {
  id: 'o1', order_number: 'ORD-TEST01', created_at: '2026-09-26T18:00:00Z',
  email: 'buyer@example.com', name: 'Buyer One', total: 42.5, payment_method: 'card',
  payment_status: 'paid', fulfillment_status: 'unfulfilled',
  items: [{ id: 'berry-cherry-15', qty: 1, pack: 1 }],
  address: { street: '3206 Arrowsmith Rd', city: 'Nanaimo', province: 'BC', postal: 'V9T 5V3', phone: '2507133371', country: 'CA' },
  subtotal: 30, shipping: 12.5, tax: 0,
};

const fails = [];
const check = (name, cond, got) => {
  if (cond) console.log(`  ok   ${name}`);
  else { console.log(`  FAIL ${name}${got !== undefined ? ` — got ${JSON.stringify(got)}` : ''}`); fails.push(name); }
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width: 1280, height: 950 } });

  const posts = [];
  let refuse = false;
  let order = JSON.parse(JSON.stringify(ORDER));

  await page.route('**/api/admin/**', r => r.fulfill({ json: {} }));
  await page.route('**/api/orders*', r => r.fulfill({ json: { orders: [order], loyaltyEnabled: false } }));
  await page.route('**/api/admin/order-notes*', r => r.fulfill({ json: { notes: {} } }));
  await page.route('**/api/admin/shipping', async r => {
    const body = JSON.parse(r.request().postData() || '{}');
    posts.push(body);
    if (body.action === 'rates') {
      return r.fulfill({ json: { rates: [
        { provider: 'shippo', id: 'rate_1', carrier: 'Canada Post', service: 'Xpresspost', amount: 18.85, currency: 'CAD', days: 3 },
      ], providers: { shippo: true, clickship: false } } });
    }
    if (body.action === 'address') {
      if (refuse) {
        return r.fulfill({ status: 400, json: { error: 'That is a AB postal code and this order was placed in BC. The province decides the tax already charged.', field: 'postal' } });
      }
      order = { ...order, address: { ...order.address, ...body.address } };
      return r.fulfill({ json: { ok: true, address: order.address, requote: true } });
    }
    return r.fulfill({ json: {} });
  });

  await page.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '1');
    sessionStorage.setItem('7oh_admin_perms', JSON.stringify([
      'overview', 'orders', 'messages', 'customers', 'products', 'promotions', 'reviews',
      'blog', 'emails', 'campaigns', 'reports', 'subscribers', 'loyalty', 'users',
    ]));
  });

  await page.goto(`http://localhost:${PORT}/admin#orders`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=ORD-TEST01', { timeout: 20000 });

  await page.locator('button', { hasText: /^Ship$/ }).first().click();
  await page.waitForSelector('text=Ship order', { timeout: 5000 });

  console.log('\n— the editor is in the modal —');
  check('shows the stored address', (await page.locator('text=Shipping to').count()) === 1);
  const addrText = await page.locator('text=Shipping to').locator('..').innerText();
  check('says there is no unit', /no unit or buzzer/i.test(addrText), addrText);

  // The editor must sit ABOVE the rate section: it is what the rates are
  // quoted against, and the last moment the address is free to fix.
  const yAddr = (await page.locator('text=Shipping to').boundingBox()).y;
  const yRates = (await page.getByText('Buy a shipping label', { exact: true }).boundingBox()).y;
  check('renders above the rate section', yAddr < yRates, { yAddr, yRates });

  console.log('\n— quote first, so there is a rate list to lose —');
  await page.locator('button', { hasText: 'Get rates' }).click();
  await page.waitForSelector('text=Xpresspost', { timeout: 5000 });
  check('a rate is on screen', (await page.locator('text=Xpresspost').count()) > 0);

  console.log('\n— open the editor —');
  await page.locator('button', { hasText: /^Edit$/ }).first().click();
  await page.waitForSelector('text=Delivery address', { timeout: 5000 });

  // Scoped by LABEL, never by index: the Orders tab behind the modal has its
  // own date inputs, and `page.locator('input').nth(n)` picks those up — which
  // reads as the modal's fields being missing.
  const provinceInput = page.getByLabel(/^Province/);
  check('province is not editable', await provinceInput.isEditable() === false);
  const provLabel = await provinceInput.locator('..').innerText();
  check('province says why', /tax/i.test(provLabel), provLabel);

  // 🔴 The cap, exercised by TYPING rather than read off the attribute: the
  // attribute is what a static test already checks, and what matters here is
  // that the browser really stops at 30.
  const unit = page.getByLabel(/Unit \/ buzzer/);
  await unit.fill('');
  await unit.type('Unit 204 buzz 204 side door by the bins');
  const typed = await unit.inputValue();
  check('unit stops at 30 characters', typed.length === 30, typed);

  console.log('\n— save, and watch what leaves the browser —');
  await unit.fill('Unit 204 — buzz 204');
  await page.locator('button', { hasText: 'Save address' }).click();
  await page.waitForTimeout(600);

  const sent = posts.filter(p => p.action === 'address').pop();
  check('a save was sent', !!sent, sent);
  check('carries the unit', sent && sent.address.unit === 'Unit 204 — buzz 204', sent && sent.address);
  check('🔴 carries NO province', sent && !('province' in sent.address), sent && Object.keys(sent.address));

  console.log('\n— 🔴 the stale quote is gone —');
  check('rate list cleared', (await page.locator('text=Xpresspost').count()) === 0);
  check('back to "Get rates"', (await page.locator('button', { hasText: 'Get rates' }).count()) === 1);
  check('the new unit is shown', /Unit 204/.test(await page.locator('text=Shipping to').locator('..').innerText()));

  console.log('\n— a refusal keeps the form open —');
  refuse = true;
  await page.locator('button', { hasText: /^Edit$/ }).first().click();
  await page.waitForSelector('text=Delivery address', { timeout: 5000 });
  const postal = page.getByLabel(/Postal code/);
  await postal.fill('T5G 2L7');
  await page.locator('button', { hasText: 'Save address' }).click();
  await page.waitForTimeout(500);
  check('form stayed open', (await page.locator('text=Delivery address').count()) === 1);
  check('the reason is on screen', /AB postal code/.test(await page.locator('text=Delivery address').locator('..').innerText()));
  check('the typing survived', (await postal.inputValue()) === 'T5G 2L7', await postal.inputValue());

  await page.screenshot({ path: 'scratchpad/ship-address-1280.png' });

  // 🔴 The modal must stay REACHABLE at both ends on a short screen. With the
  // editor open the card is 1042px tall — measured — and the overlay used to be
  // a centred, non-scrolling flex box, which put the header ~120px above the
  // top of an 800px laptop and "Mark as shipped" ~90px below the bottom with
  // nothing able to scroll to either.
  console.log('\n— the tall modal is reachable at 800px —');
  const short = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await short.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '1');
    sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['overview', 'orders', 'users']));
  });
  await short.route('**/api/admin/**', r => r.fulfill({ json: {} }));
  await short.route('**/api/orders*', r => r.fulfill({ json: { orders: [ORDER], loyaltyEnabled: false } }));
  await short.goto(`http://localhost:${PORT}/admin#orders`, { waitUntil: 'domcontentloaded' });
  await short.waitForSelector('text=ORD-TEST01', { timeout: 20000 });
  await short.locator('button', { hasText: /^Ship$/ }).first().click();
  await short.waitForSelector('text=Ship order');
  await short.locator('button', { hasText: /^Edit$/ }).first().click();
  await short.waitForSelector('text=Delivery address');
  const overlay = short.locator('div[style*="position: fixed"]').filter({ has: short.locator('text=Ship order') }).first();
  const box = await overlay.evaluate(el => ({ sh: el.scrollHeight, ch: el.clientHeight, oy: getComputedStyle(el).overflowY }));
  check('the card is taller than the screen (the case being tested)', box.sh > box.ch, box);
  check('the overlay scrolls', box.oy === 'auto' || box.oy === 'scroll', box.oy);
  await overlay.evaluate(el => { el.scrollTop = 0; });
  const head = await short.locator('text=Ship order').boundingBox();
  check('the header is on screen at the top', head.y >= 0, head && head.y);
  await overlay.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const last = await short.locator('button', { hasText: 'Mark as shipped' }).boundingBox();
  check('the last button is on screen at the bottom', last.y + last.height <= 800, last && (last.y + last.height));

  await b.close();
  console.log(`\n${fails.length ? `FAILED: ${fails.join(', ')}` : 'ALL PASS'}`);
  process.exit(fails.length ? 1 : 0);
})();
