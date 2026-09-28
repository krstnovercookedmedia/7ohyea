// Reproduces Kyle's screenshot of 2026-09-28 and proves the fix.
//
// 🔴 THE REPORT: a 100-pack line reading **$178.50** above a subtotal of
// **$300.00**, with the tax and the total both computed off the $300. Not a
// rounding slip — the same product priced from two different catalogues.
//
// 🔑 HOW IT IS REPRODUCED, and this is the whole trick: `<CatalogSync/>` and
// `/cart` each fetched `/api/products` SEPARATELY, so the failure needs the
// FIRST request to fail and the SECOND to succeed. Both hit the same URL, so
// they cannot be told apart by path — the stub counts them instead and refuses
// request #1. That is exactly what a 4s `fetchWithTimeout` deadline does on a
// cold start, and CatalogSync never retries, so the store kept the bundled
// fallback for the rest of the session.
//
// ⚠️ The bundled fallback is what makes the gap $121.50 rather than a cent:
// tablets carry no pack ladder in `products.ts`, so `packPrice` falls through
// to `price × qty` — 100 × $3.00 = $300.
//
// ⚠️ It must be run against a build of the CART PAGE, not the dev server, and
// re-run against the previous commit to be sure it is not vacuous. Before the
// fix it reports a split; after it, both numbers agree.
//
//   npm run build && PORT=3131 npx next start -p 3131
//   PORT=3131 node scratchpad/verify-cart-catalog.js
//
// ⚠️ Keys: the age gate is `7oh_age` (not `7oh_age_ok`) and the cart's zustand
// key is `7oh-cart` with a HYPHEN. Seed either wrong and the page renders an
// empty cart with no rows at all, which reads as the cart being broken.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3131;

// The live database prices this 100-pack at $178.50. The bundled catalogue has
// no ladder for it and answers 100 × $3.00 = $300.00.
const PACK = 100;
const LADDER_PRICE = 178.5;
const FALLBACK_PRICE = 300;

const LIVE_PRODUCT = {
  id: 'mojito-15',
  name: '15 mg 7OH Tablet - Mojito (Mint/Lime)',
  sub: 'Lowest strength',
  img: '/products/mojito-15.webp',
  cat: 'tab7oh', strength: 's15', tone: 't3',
  price: 3,
  packPrices: { '1': 3, '100': LADDER_PRICE },
  stock: null, active: true,
};

const SEED = () => {
  localStorage.setItem('7oh_age', '1');
  localStorage.setItem('7oh-cart', JSON.stringify({
    state: { items: [{ id: 'mojito-15', qty: 1, pack: 100 }] }, version: 0,
  }));
};

const money = (s) => {
  const m = /\$([\d,]+\.\d{2})/.exec(s || '');
  return m ? Number(m[1].replace(/,/g, '')) : null;
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const fails = [];
  const ok = (name, cond, extra = '') => {
    console.log(`${cond ? '  ok  ' : 'FAIL  '}${name}${extra ? '  — ' + extra : ''}`);
    if (!cond) fails.push(name);
  };

  const page = await b.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.addInitScript(SEED);

  // 🔴 Request #1 is REFUSED. That is CatalogSync's, and simulating its timeout
  // is the entire reproduction: with two independent fetches, one failing left
  // the store on the bundled list while the cart page's own list was correct.
  let n = 0;
  await page.route('**/api/products*', async (route) => {
    n += 1;
    if (n === 1) return route.fulfill({ status: 500, json: { error: 'simulated timeout' } });
    return route.fulfill({ json: { products: [LIVE_PRODUCT] } });
  });

  await page.goto(`http://localhost:${PORT}/cart`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Mojito', { timeout: 20000 });
  // Let the second request land and the store re-render.
  await page.waitForTimeout(2500);

  ok('both /api/products requests were made', n >= 2, `${n} request(s)`);

  const body = await page.locator('body').innerText();

  // The row's own total, and the summary's Subtotal line.
  const rowText = await page.locator('text=/\\$178\\.50|\\$300\\.00/').first().innerText().catch(() => '');
  const subtotalRow = await page.locator('text=Subtotal').first()
    .locator('xpath=..').innerText().catch(() => '');
  const subtotal = money(subtotalRow);

  console.log(`  ··  row shows ${rowText || '(not found)'} · subtotal ${subtotal}`);

  // 🔴 THE ASSERTION THE WHOLE SCRIPT EXISTS FOR. Before the fix this is
  // 300 against a $178.50 line — the screenshot.
  ok('the subtotal is the LADDER price, not price × qty',
    subtotal === LADDER_PRICE, `got ${subtotal}, fallback would be ${FALLBACK_PRICE}`);

  ok('the fallback price appears NOWHERE on the page',
    !body.includes('$300.00'), body.includes('$300.00') ? 'still showing $300.00' : '');

  ok('the line and the subtotal agree',
    money(rowText) === subtotal, `${money(rowText)} vs ${subtotal}`);

  // ⚠️ At the CART step the footer reads "Total before shipping & tax", not
  // "Total" — Kyle's screenshot was the CHECKOUT step, one screen further on,
  // where the shipping and tax lines are filled in from this same figure. The
  // first version of this script looked for `/^Total$/`, found nothing, and
  // reported `null` against correct code. Assert the label that is there.
  const totalRow = await page.locator('text=Total before shipping').first()
    .locator('xpath=..').innerText().catch(() => '');
  const total = money(totalRow);
  ok('the footer total is built on the right subtotal', total === LADDER_PRICE,
    `total ${total} (the bug carried ${FALLBACK_PRICE} into shipping and tax)`);

  await page.close();
  await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nall good');
  process.exit(fails.length ? 1 : 0);
})();
