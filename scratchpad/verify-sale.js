// Does a percentage sale actually reach the storefront?
//
// The sandbox has no Supabase, so /api/products falls back to the bundled
// catalogue and no product carries `sale_percent`. This intercepts that one
// response and injects a 15% sale onto the first product, which exercises the
// real client path end to end: dbToProduct's shape, ProductCard's price and
// badge, the product page's heading, and every pack tier on the buy box.
//
//   npm run build && npx next start -p 3114 &
//   node scratchpad/verify-sale.js
const { chromium } = require('playwright');

const PORT = process.env.PORT || '3114';
const PCT = 15;

const ok = (label, pass, detail = '') =>
  console.log(`${pass ? '  ok  ' : '  FAIL'} ${label}${detail ? ' — ' + detail : ''}`);

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.PW_CHROMIUM_PATH
      || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  // 🔴 Fetch the real payload ONCE here, not inside the route handler.
  //
  // /api/products takes ~7 seconds in this sandbox (it waits out its Supabase
  // timeout before falling back to the bundled catalogue) and the page's own
  // `fetchWithTimeout` gives up well before that — so a handler that awaited
  // route.fetch() made the page abort, keep its SEEDED catalogue and raise the
  // "Live prices couldn't be loaded" notice. Every assertion then failed, which
  // looks exactly like the sale not working. Cached and served instantly, the
  // page gets the real shape inside its own deadline.
  const payload = await fetch(`http://127.0.0.1:${PORT}/api/products`).then(r => r.json());
  const pick = Math.max(0, payload.products.findIndex(
    p => p.packPrices && Object.keys(p.packPrices).length > 1));
  payload.products[pick] = { ...payload.products[pick], salePercent: PCT };
  const target = payload.products[pick];
  const bodyText = JSON.stringify(payload);

  let seen = null;
  const injected = new Promise(res => { seen = res; });
  await page.route('**/api/products*', async route => {
    // NOT `{ response, body }` — that carries the original Content-Length over
    // and truncates a body that grew.
    await route.fulfill({ status: 200, contentType: 'application/json', body: bodyText });
    seen();
  });

  // ── The shop grid ────────────────────────────────────────────────────────
  await page.goto(`http://127.0.0.1:${PORT}/shop`, { waitUntil: 'domcontentloaded' });
  const gate = await page.$('.age-gate button');
  if (gate) await gate.click();
  // 🔴 NOT waitForSelector('.product-card-hover'): /shop seeds its state from
  // the bundled catalogue, so a card is on screen before the fetch is even
  // sent. Waiting for a card would measure the SEEDED catalogue and report the
  // sale as missing. Wait for the intercepted response instead — in this
  // sandbox it takes ~7s, because /api/products waits out its Supabase timeout.
  await Promise.race([injected, new Promise((_, rj) => setTimeout(() => rj(new Error('no /api/products in 30s')), 30000))]);
  await page.waitForTimeout(800);

  if (!target) { console.log('  FAIL  the /api/products intercept never fired'); process.exit(1); }
  console.log(`Sale: ${PCT}% on ${target.id} (list $${target.price})`);

  const card = await page.evaluate(id => {
    const link = [...document.querySelectorAll('a[href*="/product/"]')]
      .find(a => a.getAttribute('href') === `/product/${id}`);
    const el = link?.closest('.product-card-hover');
    if (!el) return null;
    const t = el.textContent;
    return {
      text: t,
      struck: [...el.querySelectorAll('*')]
        .filter(e => getComputedStyle(e).textDecorationLine.includes('line-through'))
        .map(e => e.textContent.trim()),
    };
  }, target.id);

  const expectedUnit = Math.round(target.price * (1 - PCT / 100) * 100) / 100;
  ok('card shows the sale price', !!card && card.text.includes(`C$${expectedUnit.toFixed(2)}`),
    `expected C$${expectedUnit.toFixed(2)}`);
  ok('card strikes through the regular price',
    !!card && card.struck.some(s => s.includes(target.price.toFixed(2))),
    card ? JSON.stringify(card.struck) : '');
  ok(`card carries a "${PCT}% off" badge`, !!card && /15% off/i.test(card.text));

  // ── The product page ─────────────────────────────────────────────────────
  await page.goto(`http://127.0.0.1:${PORT}/product/${target.id}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);

  const tiers = Object.keys(target.packPrices || {}).map(Number).sort((a, b) => a - b);
  const shown = await page.evaluate(() => {
    const grid = document.querySelector('.buy-row')?.closest('.card');
    return grid ? grid.textContent.replace(/\s+/g, ' ') : document.body.textContent.replace(/\s+/g, ' ');
  });

  let allTiers = true;
  for (const q of tiers) {
    const want = Math.round(target.packPrices[q] * (1 - PCT / 100) * 100) / 100;
    const hit = shown.includes(`$${want.toFixed(2)}`);
    if (!hit) { allTiers = false; console.log(`        tier ${q}: expected $${want.toFixed(2)}, not found`); }
  }
  ok(`all ${tiers.length} pack tiers are discounted`, allTiers);

  // The regular price must still be visible as the "was" — that is what makes
  // the sale legible rather than just cheaper.
  const firstList = target.packPrices[tiers[0]];
  ok('the regular pack price is still shown as the "was"',
    shown.includes(`$${firstList.toFixed(2)}`), `looking for $${firstList.toFixed(2)}`);

  // ── The cart charges the sale price ──────────────────────────────────────
  const addBtn = await page.$('.buy-row button.btn-primary');
  if (addBtn) {
    await addBtn.click();
    await page.waitForTimeout(700);
    await page.goto(`http://127.0.0.1:${PORT}/cart`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    const cart = (await page.textContent('body')).replace(/\s+/g, ' ');
    const wantPack = Math.round(target.packPrices[tiers[0]] * (1 - PCT / 100) * 100) / 100;
    ok('the cart line uses the sale price',
      cart.includes(`$${wantPack.toFixed(2)}`), `looking for $${wantPack.toFixed(2)}`);
  } else {
    ok('add to cart button found', false);
  }

  await browser.close();
})();
