// Proves `canRenderImage` end to end, through the REAL next/image optimizer, on
// the shop grid.
//
// 🔴 **Why /shop and not /blog, which is what was reported.** Both pages use the
// same predicate, but `/blog` is a SERVER component — its posts are read from
// Supabase during the render, so a Playwright route intercept cannot reach them
// and there is no way from here to put a post carrying a foreign cover URL on
// that page. `/shop` is a client component fed by `/api/products`, so a product
// with a foreign `img` IS reachable, and `ProductCard` is the second place the
// same fault lived (the admin image field accepts a pasted value).
//
// 🔴 What only a browser can show: the fault was never in the markup. The <img>
// was always present and correctly formed, pointing at a /_next/image URL that
// answers 400 because the host is not in remotePatterns. `naturalWidth` after
// load is the only thing that separates "rendered a picture" from "rendered a
// broken icon".
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3155;

const base = {
  cat: 'tab7oh', strength: 's15', tone: 't1', price: 3.5, compare_at: 0,
  sub: 'Single tablet', size: '15 mg', purity: 'Lab-tested', form: 'Pressed tablet',
  rating: 0, reviews: 0, badge: '', blurb: 'Stub.', use_note: 'Research use only',
  warning: 'Not for human consumption', active: true, sort_order: 1, stock: null,
};
const PRODUCTS = [
  // The shape that breaks: a perfectly valid https URL on a host the optimizer
  // does not allow. This is what a pasted image URL looks like.
  { ...base, id: 'foreign-host', name: 'Foreign host image', img: 'https://cdn.babylovegrowth.ai/hero.png', sort_order: 1 },
  // A local path, which never reaches the allow-list.
  { ...base, id: 'local-path', name: 'Local path image', img: '/products/berry-cherry-15.webp', sort_order: 2 },
  // No image at all — the honest placeholder tile.
  { ...base, id: 'no-image', name: 'No image', img: '', sort_order: 3 },
];

const fails = [];
const check = (name, cond, got) => {
  if (cond) console.log(`  ok   ${name}`);
  else { console.log(`  FAIL ${name}${got !== undefined ? ` — got ${JSON.stringify(got)}` : ''}`); fails.push(name); }
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width: 1280, height: 1200 } });

  const optimizer = [];
  page.on('response', r => {
    const u = r.url();
    if (u.includes('/_next/image')) optimizer.push({ status: r.status(), url: decodeURIComponent(u) });
  });

  // Served instantly. An `await route.fetch()` here would take ~7s in the
  // sandbox — longer than the page's own fetchWithTimeout — so the page would
  // abort and keep its SEEDED catalogue, and the stub would silently do nothing.
  await page.route('**/api/products*', r => r.fulfill({ json: { products: PRODUCTS } }));
  // The age gate intercepts every click and hides the grid until it is passed.
  await page.addInitScript(() => { try { localStorage.setItem('7oh_age', '1'); } catch {} });

  await page.goto(`http://localhost:${PORT}/shop`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Foreign host image', { timeout: 25000 });
  await page.waitForTimeout(2500);   // let every <img> decode or fail

  console.log('\n— what the page asked the optimizer for —');
  for (const o of optimizer) {
    const q = o.url.slice(o.url.indexOf('url=') + 4, o.url.indexOf('&w='));
    console.log(`  ${o.status}  ${q}`);
  }
  const refused = optimizer.filter(o => o.status === 400);
  check('🔴 nothing is sent to the optimizer that it refuses', refused.length === 0,
    refused.map(r => r.url.slice(0, 140)));

  console.log('\n— every rendered image is a real picture —');
  const imgs = await page.locator('.product-card-hover img').evaluateAll(els =>
    els.map(e => ({ src: e.currentSrc || e.src, w: e.naturalWidth, complete: e.complete }))
       .filter(i => i.src));
  check('the grid rendered', imgs.length > 0, imgs.length);
  const broken = imgs.filter(i => !i.complete || i.w === 0);
  check('🔴 no broken image on the grid', broken.length === 0, broken.map(i => i.src.slice(0, 120)));

  const leaked = imgs.filter(i => i.src.includes('babylovegrowth'));
  check('🔴 the foreign URL never reaches the DOM', leaked.length === 0,
    leaked.map(i => i.src.slice(0, 120)));

  console.log('\n— the foreign-image product falls back to the placeholder tile —');
  const card = page.locator('.product-card-hover', { hasText: 'Foreign host image' });
  check('that card renders no <img> at all', await card.locator('img').count() === 0);
  check('it renders the placeholder instead', await card.locator('.product-float').count() === 1);

  console.log('\n— and the good ones still work —');
  const local = page.locator('.product-card-hover', { hasText: 'Local path image' });
  check('a local path still renders its photo', await local.locator('img').count() === 1);

  await page.screenshot({ path: 'scratchpad/blog-covers.png' });
  await b.close();
  console.log(`\n${fails.length ? `FAILED: ${fails.join(', ')}` : 'ALL PASS'}`);
  process.exit(fails.length ? 1 : 0);
})();
