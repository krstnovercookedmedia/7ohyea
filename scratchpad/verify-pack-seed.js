// Does the pack picker still hold 0.1 g once the real catalogue lands?
//
// Reported 2026-11-09 on `MGM-15-powder`: ".5g of this keeps coming up as .1g
// in the cart", with an order reading `1x 98% Pure MGM-15 Powder   0.1 g`.
//
// 🔴 The one thing only a browser can answer: what `pack` the ADD actually
// carries. The page seeds the picker from the BUNDLED catalogue and corrects it
// from `/api/products`; a static test can see both halves but not that the
// selection survives the swap. So every case below reads the persisted cart
// line — the exact value `/api/orders` is then handed.
//
// 🔴 And the trap the whole bug rests on: the product MUST be absent from the
// bundled `PRODUCTS`, or `products.find(id)` succeeds on the first render and
// the defect cannot reproduce. The stub below uses a DB-only id on purpose.
//
//   PORT=3232 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium \
//     node scratchpad/verify-pack-seed.js
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3232;

const line = s => console.log(s);
let bad = 0;
function check(ok, label, detail) {
  line(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) bad++;
  return ok;
}

// Exactly what /admin held when this was reported: sold by weight, a ladder of
// 0.5 g and 1 g, nothing at 0.1 g, and a per-0.1 g price of $58.
const MGM = {
  id: 'MGM-15-powder',
  name: '98% Pure MGM-15 Powder',
  sub: 'Mid strength',
  cat: 'mgm', strength: 'powder', tone: 't1',
  price: 58, compareAt: 65,
  unit: { label: 'g', per: 10 },
  packPrices: { 5: 65, 10: 130 },
  count: '0.5 g', mg: '', purity: '', form: 'Powder',
  rating: 0, reviews: 0, blurb: 'Test fixture.', use: '', serving: '0.5 g',
  active: true,
};

// A bundled tablet, served alongside so case 5 has something to resolve.
// ⚠️ Leaving it out empties the catalogue for that id and the page renders
// "This product isn't available" — no tiles at all, which reads as the fix
// having broken tablets.
const BERRY = {
  id: 'berry-cherry-15', name: '15 mg 7OH Tablet - Berry Cherry', sub: 'Lowest strength',
  cat: 'tab7oh', strength: 's15', tone: 't6', price: 3, compareAt: 3.5,
  count: 'Single tablet', mg: '15 mg', purity: '', form: 'Pressed tablet',
  rating: 0, reviews: 0, blurb: 'Test fixture.', use: '', serving: 'Single tablet',
  active: true,
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width: 1280, height: 900 } });

  // ⚠️ The age-gate key is `7oh_age`, not `7oh_age_ok`. Seed the wrong one and
  // the overlay intercepts every click, which reads as the page being broken.
  await page.addInitScript(() => {
    localStorage.setItem('7oh_age', '1');
    localStorage.removeItem('7oh-cart');
  });

  // ⚠️ Playwright tries the LAST-registered route first, so the catch-all goes
  // on before the /products stub or it swallows it.
  await page.route('**/api/**', r => r.fulfill({ json: {} }));
  // Served instantly: unstubbed this waits out its own timeout (~7s here),
  // which is longer than the page's fetchWithTimeout — the request aborts, the
  // seeded catalogue is kept, and the defect cannot appear.
  await page.route('**/api/products**', r => r.fulfill({ json: { products: [MGM, BERRY] } }));
  await page.route('**/api/reviews**', r => r.fulfill({ json: { reviews: [], count: 0, avg: 0, dist: [] } }));

  const open = async () => {
    // about:blank first: navigating to the same URL is not a reload for React.
    await page.goto('about:blank');
    await page.goto(`http://127.0.0.1:${PORT}/product/${MGM.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.pack-tier', { timeout: 20000 });
    // The swap from the bundled catalogue happens on the /api/products response.
    await page.waitForFunction(
      () => [...document.querySelectorAll('.pack-tier-qty')].some(e => e.textContent.trim() === '0.5 g'),
      { timeout: 20000 },
    );
  };
  // ⚠️ The chosen tile carries NO aria-pressed — selection is the inline
  // `border: 2px solid var(--forest)` the component writes. Read that, or
  // "which one is selected" silently answers "none" for every tile and the
  // check passes against the bug.
  const tiles = () => page.$$eval('.pack-tier', els => els.map(e => ({
    label: e.querySelector('.pack-tier-qty')?.textContent.trim(),
    total: e.querySelector('.pack-tier-total')?.textContent.trim(),
    on: /2px solid/.test(e.style.border || ''),
  })));
  const cart = () => page.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('7oh-cart') || 'null')?.state ?? null; }
    catch { return null; }
  });
  const addToCart = async () => {
    await page.locator('.buy-row button.btn-primary').first().click();
    await page.waitForTimeout(500);
  };

  // ── 1. The tiles describe the product, not the stand-in tablet ────────────
  line('\n1. the pack picker on a DB-only powder');
  await open();
  const t = await tiles();
  check(t.length === 2, 'two tiles, from the ladder rather than PACK_TIERS', JSON.stringify(t.map(x => x.label)));
  check(t[0]?.label === '0.5 g' && t[1]?.label === '1 g', 'labelled in grams', JSON.stringify(t.map(x => x.label)));
  check(!t.some(x => x.label === '0.1 g'), 'no 0.1 g tile — the product does not sell one');
  check(t[0]?.total === '$65.00', '0.5 g costs its ladder price, not qty x price', t[0]?.total);

  // ── 2. The SELECTION moved with them ──────────────────────────────────────
  // 🔴 This is the defect. Before the fix the tiles relabelled themselves and
  // `pack` stayed at the tablet-seeded 1, so NO tile was selected at all.
  line('\n2. which tile is selected');
  const sel = t.filter(x => x.on);
  check(sel.length === 1, 'exactly one tile is selected', `${sel.length} selected`);
  check(sel[0]?.label === '0.5 g', 'it is the smallest size actually sold', sel[0]?.label);

  // ── 3. What the ADD actually carries ──────────────────────────────────────
  line('\n3. the line that lands in the cart');
  await addToCart();
  const c1 = await cart();
  const l1 = c1?.items?.[0];
  check(!!l1, 'a line was added at all (else everything below is vacuous)');
  check(l1?.id === MGM.id, 'carries the right product', l1?.id);
  check(l1?.pack === 5, 'carries pack 5 — 0.5 g, NOT 1 (0.1 g)', `pack=${l1?.pack}`);
  check(l1?.qty === 1, 'one of them', `qty=${l1?.qty}`);

  // ── 4. The other size still reaches the cart as itself ────────────────────
  // ⚠️ This does NOT prove the no-clobber guard: `/api/products` resolves once,
  // so after the swap there is no second catalogue change for a guardless
  // effect to overwrite the choice on. That property is pinned statically in
  // `packSeed.test.ts` ("corrects only a selection the product cannot honour"),
  // mutation-checked against `setPack(smallestPackFor(p))`.
  line('\n4. picking the other size');
  await open();
  await page.locator('.pack-tier').nth(1).click();
  await page.waitForTimeout(300);
  const t2 = await tiles();
  check(t2.find(x => x.on)?.label === '1 g', 'picking the second tile selects 1 g', t2.find(x => x.on)?.label);
  await addToCart();
  const l2 = (await cart())?.items?.[0];
  check(l2?.pack === 10, 'the cart carries pack 10 — 1 g', `pack=${l2?.pack}`);

  // ── 5. A bundled product is untouched ─────────────────────────────────────
  // It was found on the FIRST render, so it was always seeded correctly; the
  // fix must not move it.
  line('\n5. a bundled tablet, unchanged');
  await page.goto('about:blank');
  await page.goto(`http://127.0.0.1:${PORT}/product/berry-cherry-15`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pack-tier', { timeout: 20000 });
  const t4 = await tiles();
  check(t4.find(x => x.on)?.label === 'Single', 'a tablet still opens on its single unit', t4.find(x => x.on)?.label);

  line(`\n${bad ? `✗ ${bad} FAILED` : '✓ all passed'}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
