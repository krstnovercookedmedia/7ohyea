/**
 * Learn which Wix product each review belongs to, from the browser console.
 *
 *   1. Open  manage.wix.com → Catalog → Products.
 *   2. Open DevTools → Console (F12, or ⌥⌘J on a Mac).
 *   3. Paste this whole file, press Enter.
 *   4. Leave the tab alone. It pages through the catalogue, then downloads
 *      `wix-product-ids.json` and prints a table.
 *   5. Send me that file.
 *
 * Runs in YOUR browser because the sandbox has no egress to Wix.
 *
 * ── Why this is a separate step ──────────────────────────────────────────────
 *
 * `wix-reviews-dashboard.js` came back with 135 reviews keyed by Wix's internal
 * product UUID — `entityId: "794c2905-…"` — not by a name. The dashboard table
 * shows names because it looks them up separately, and that lookup is a
 * different response from the one carrying the reviews.
 *
 * 🔴 **This is not a guessable mapping and must not be guessed.** Two of the
 * twenty could be told apart by review count alone (22 reviews at 4.91 is
 * lime-30, 11 at 4.82 is berry-cherry-15, both matching what was imported
 * before), but three separate products have exactly 2 reviews averaging 5.00
 * and nothing distinguishes them. Attaching a review to the wrong product is a
 * false statement about that product — the same reason redirects.ts refuses to
 * send `50mg-sr17018-tablet-orange` to `/product/orange-50` on the strength of
 * the word "orange", and the reason the missing product photos were left as
 * placeholders rather than borrowed from other products.
 *
 * ── How it finds them ────────────────────────────────────────────────────────
 *
 * The same capture trick as the reviews grabber: patch `fetch`/XHR, let the
 * page load, and read the JSON underneath rather than the rendered table. The
 * twenty ids we actually need are listed below, so the output can say plainly
 * which ones were found and which were not — an unresolved id has to be visible
 * rather than silently absent, because a review whose product is unknown must
 * not be imported at all.
 *
 * A product may be **archived or deleted** in Wix and still have reviews, so a
 * missing id is a real possibility, not necessarily a failed capture. If any are
 * missing, open the Reviews page and read the product name off the row by hand;
 * that column is populated from somewhere even for retired products.
 */
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // The product ids carrying reviews, from the 135 captured on 2026-09-06.
  // Comments are the review count, purely so a partial result is easy to weigh.
  const WANTED = new Map(Object.entries({
    'af654225-662f-42e5-ac51-fbebc88f63ed': 22,
    'fa43e2e4-0d1d-4048-ae55-a10f1e31b5dc': 20,
    '794c2905-884d-4f18-bc86-548255569b52': 14,
    '1620f924-300d-410d-808d-72d113cf4470': 11,
    '88b05bd2-e1a4-4712-b6b8-f474486c6a32': 9,
    '5fa740be-dee9-4995-8f1d-ab15fdac4c98': 8,
    'd1a47c5b-29f8-4e2e-a539-367b57042128': 7,
    '90dc5ae4-30a1-4ec4-92de-53d7f464db0a': 6,
    '85b261a4-d7fe-47bd-af87-25a5d37e4b4b': 5,
    '0803f393-e9d4-4bcd-b767-5cc42b57a943': 5,
    'b8c29549-78f1-44a8-b72f-a0479a7b91fb': 4,
    '566138db-91b2-4735-85de-c7324949dba4': 4,
    'fb366135-0b50-4394-abcf-c24074ce8dba': 4,
    'ef82fcf0-34c5-4520-aac0-7627b8de6880': 3,
    '86876641-55a0-4052-8633-f583df86b051': 3,
    '4eb343b8-58e1-44fe-815e-dd0210c16b61': 3,
    '0a626c64-5402-40f7-8880-51776023bbec': 2,
    'ec38becc-bf76-418f-9e2e-071b0445e6bd': 2,
    'dee635e4-194b-4e2a-a5b7-fe456089e765': 2,
    '429a9f88-0fef-4e6d-9e22-5865eaef9c8e': 1,
  }));

  const payloads = [];
  const found = new Map();          // product id → {name, slug, sku, visible}

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    res.clone().json().then(j => payloads.push(j)).catch(() => {});
    return res;
  };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (...args) {
    this.addEventListener('load', () => {
      try { payloads.push(JSON.parse(this.responseText)); } catch {}
    });
    return origOpen.apply(this, args);
  };
  const restore = () => { window.fetch = origFetch; XMLHttpRequest.prototype.open = origOpen; };

  // Any object carrying an id and a name is a candidate. Kept broad on purpose:
  // this runs against pages whose response shapes I cannot read from here, and a
  // narrow filter that matches nothing is indistinguishable from "no products".
  const walk = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 12) return;
    if (Array.isArray(node)) { node.forEach(n => walk(n, depth + 1)); return; }
    const id = node.id ?? node._id ?? node.productId;
    const name = node.name ?? node.title ?? node.productName;
    if (typeof id === 'string' && typeof name === 'string' && name.trim() && !found.has(id)) {
      found.set(id, {
        name: name.trim(),
        slug: node.slug ?? node.urlPart ?? node.productPageUrl?.path ?? null,
        sku: node.sku ?? null,
        visible: node.visible ?? node.published ?? null,
      });
    }
    for (const v of Object.values(node)) walk(v, depth + 1);
  };

  const clickByText = re => {
    const el = [...document.querySelectorAll('button,a,[role="button"],[role="tab"]')]
      .find(b => {
        const t = ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || '')).trim();
        return re.test(t) && !b.disabled && b.offsetParent !== null;
      });
    if (el) { el.click(); return true; }
    return false;
  };

  // Nudge the page into re-querying, since the first response predates the patch.
  clickByText(/^(products|all products)$/i);
  await sleep(2500);

  let quiet = 0;
  for (let round = 1; round <= 40 && quiet < 3; round++) {
    const before = found.size;
    payloads.splice(0).forEach(p => walk(p));

    const advanced = clickByText(/^(next|load more|show more)$/i) || clickByText(/next page|›|→/i);
    if (!advanced) {
      const scroller = [...document.querySelectorAll('div')]
        .filter(d => d.scrollHeight > d.clientHeight + 200)
        .sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      else window.scrollTo(0, document.body.scrollHeight);
    }
    await sleep(1600);
    payloads.splice(0).forEach(p => walk(p));
    quiet = found.size > before ? 0 : quiet + 1;
    console.log(`round ${round} — ${found.size} named objects, ` +
                `${[...WANTED.keys()].filter(id => found.has(id)).length}/20 wanted`);
  }
  restore();

  const matched = [...WANTED.entries()]
    .map(([id, n]) => ({ reviews: n, id, name: found.get(id)?.name ?? null,
                         slug: found.get(id)?.slug ?? null }))
    .sort((a, b) => b.reviews - a.reviews);
  const missing = matched.filter(m => !m.name);

  const payload = {
    grabbedAt: new Date().toISOString(),
    matched,
    missing: missing.map(m => m.id),
    // Everything named that was seen, so an id that failed to match can still be
    // resolved here by eye rather than by another run.
    allSeen: [...found.entries()].map(([id, v]) => ({ id, ...v })),
  };

  window.__wixProducts = payload;
  window.__saveProducts = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)],
                                          { type: 'application/json' }));
    a.download = 'wix-product-ids.json';
    document.body.appendChild(a); a.click(); a.remove();
  };
  window.__saveProducts();

  console.table(matched);
  console.log(`\n✅ ${20 - missing.length} of 20 resolved. ${found.size} products seen in total.`);
  if (missing.length) {
    console.warn(`⚠️  ${missing.length} unresolved — probably archived or deleted products:`);
    missing.forEach(m => console.warn(`   ${m.id}  (${m.reviews} reviews)`));
    console.warn('   Read their names off the Product column on the Reviews page.');
  }
  console.log('If the download was blocked, run  __saveProducts()');
})();
