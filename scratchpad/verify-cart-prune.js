// Does a cart holding a product that no longer exists actually clear itself?
//
// Reported 2026-09-12: badge 2, no rows, $0.00 subtotal, and a live "Continue
// to checkout". Unit tests cover the store; this checks what a customer sees.
//
// ⚠️ TWO sandbox traps, both of which present as "the fix does not work":
//
//  1. /api/products has no Supabase here and waits out its timeout (~7s) before
//     falling back — LONGER than the page's own fetchWithTimeout, so the fetch
//     aborts, `.catch(() => {})` swallows it, and setCatalog is never called at
//     all. The prune then correctly does nothing. So the route MUST be stubbed
//     and served instantly; do not `await route.fetch()` it.
//  2. The bundled fallback catalogue still CONTAINS the eight retired products,
//     so a real retired id (lime-30) is not a reproduction even once the
//     catalogue lands. The stub below decides what is live.
//
//   PORT=3210 node scratchpad/verify-cart-prune.js
const { chromium } = require('playwright');

const PORT = process.env.PORT || 3210;
const BASE = `http://localhost:${PORT}`;
const EXE = process.env.PW_CHROMIUM_PATH || undefined;

const cases = [
  { name: 'only a retired line', items: [{ id: 'a-retired-product', qty: 2, pack: 1 }], expectEmpty: true, expectNotice: 1 },
  { name: 'retired + healthy', items: [{ id: 'a-retired-product', qty: 2, pack: 1 }, { id: 'orange-50', qty: 1, pack: 1 }], expectEmpty: false, expectNotice: 1 },
  { name: 'healthy only', items: [{ id: 'orange-50', qty: 1, pack: 1 }], expectEmpty: false, expectNotice: 0 },
];

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  let failures = 0;

  // Fetch the real payload ONCE, up front, then serve it from memory. Letting
  // each page await the route makes the page's own fetch time out first.
  const seed = await fetch(`${BASE}/api/products`).then(r => r.json());
  const liveProducts = (seed.products || []).filter(p => p.id !== 'a-retired-product');
  console.log(`stub catalogue: ${liveProducts.length} products\n`);

  for (const c of cases) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.route('**/api/products*', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ products: liveProducts }),
    }));
    // Seed the persisted cart before any app code runs, and pass the age gate
    // so the overlay is not in the way.
    await page.addInitScript(state => {
      localStorage.setItem('7oh-cart', JSON.stringify({ state, version: 0 }));
      localStorage.setItem('age-verified', '1');
    }, { items: c.items, buyNow: null });

    await page.goto(`${BASE}/cart`, { waitUntil: 'domcontentloaded' });
    // /api/products waits out its timeout here (~7s) before falling back, and
    // the prune only runs once that lands. A fixed short wait measures the
    // BEFORE state and reads as the fix not working.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1200);

    const seen = await page.evaluate(() => {
      const text = document.body.innerText;
      const btn = [...document.querySelectorAll('a,button')]
        .find(b => /continue to checkout/i.test(b.textContent || ''));
      const badge = document.querySelector('.cart-badge, [class*="badge"]');
      return {
        empty: /your cart is empty/i.test(text),
        notice: (text.match(/We removed \d+ item/g) || []).length,
        staleWarning: /no longer available\./.test(text) && !/We removed/.test(text),
        checkoutVisible: !!btn,
        badge: badge ? badge.textContent.trim() : '',
        stored: JSON.parse(localStorage.getItem('7oh-cart') || '{}').state?.items ?? [],
      };
    });

    const problems = [];
    if (seen.empty !== c.expectEmpty) problems.push(`empty=${seen.empty}, expected ${c.expectEmpty}`);
    if (seen.notice !== c.expectNotice) problems.push(`notice x${seen.notice}, expected ${c.expectNotice}`);
    if (seen.staleWarning) problems.push('the OLD "no longer available" warning is still rendering');
    if (seen.stored.some(i => i.id === 'a-retired-product')) problems.push('the retired line is still in localStorage');
    if (c.expectEmpty && seen.checkoutVisible) problems.push('🔴 "Continue to checkout" on an empty cart');

    console.log(`${problems.length ? '✗' : '✓'} ${c.name}`);
    console.log(`    empty=${seen.empty} notice=${seen.notice} badge=${seen.badge || '-'} stored=${JSON.stringify(seen.stored)}`);
    for (const p of problems) console.log(`    ! ${p}`);
    failures += problems.length ? 1 : 0;
    await ctx.close();
  }

  await browser.close();
  console.log(failures ? `\n${failures} case(s) failed` : '\nall cases pass');
  process.exit(failures ? 1 : 0);
})();
