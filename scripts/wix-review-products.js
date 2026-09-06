/**
 * Read the PRODUCT column off the Wix reviews table, from the browser console.
 *
 *   1. Open  manage.wix.com → Customers & Leads → Reviews  (the Published tab).
 *   2. Open DevTools → Console (F12, or ⌥⌘J on a Mac).
 *   3. Paste this whole file, press Enter.
 *   4. **Click through the pages yourself**, at your own pace. It watches while
 *      you do, and prints a running count. Take as long as you like.
 *   5. When you have reached the last page, run  `__saveRows()`  in the console
 *      and send me the file. It also saves itself after five minutes.
 *
 * 🔴 **You drive the paging, on purpose.** The first version clicked Next
 * itself and captured only page one — the table did not advance, and the run
 * still reported a confident "48 row blocks" because it was counting what it
 * had, not what existed. Rather than guess at another selector for a control I
 * cannot see from here, this watches the DOM and lets you do the part a person
 * can do reliably. It reads whatever is on screen whenever it changes, so it
 * cannot get out of step with where you actually are.
 *
 * ── Why this exists ──────────────────────────────────────────────────────────
 *
 * `wix-reviews-dashboard.js` captured all 135 reviews, but Wix keys them to an
 * internal product UUID (`entityId: "794c2905-…"`) with no name attached. The
 * obvious next move — capture the catalogue from Catalog → Products the same
 * way — **returned nothing at all**: that page fetches over a transport the
 * fetch/XHR patch never sees, so `allSeen` came back empty. Not "no match
 * found"; no data observed.
 *
 * So this reads the rendered table instead. That is normally the wrong choice
 * here — `wix-reviews-dashboard.js` explicitly refuses to, because the body
 * text on screen is truncated and a clipped review still looks like a review.
 * But **the Product column is not truncated**, and it is the only field being
 * read. The review text still comes from the captured JSON; nothing about the
 * reviews themselves is taken from the DOM.
 *
 * ── How the join works ───────────────────────────────────────────────────────
 *
 * Each row's full text is recorded verbatim rather than parsed into columns.
 * The table's markup cannot be checked from the sandbox, so a guess at which
 * cell is which would fail silently and produce a plausible-looking mapping
 * that is wrong — which for a review means asserting that a customer said
 * something about a product they never bought.
 *
 * Instead the rows are matched back to the captured reviews on **title and
 * author**, both of which are already known exactly from the JSON. A row that
 * cannot be matched is reported rather than dropped, and any product left
 * unresolved keeps its reviews out of the import entirely.
 */
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rows = new Map();          // row text → {text, seenOnPage}

  // The widest element that is not itself a row: whatever holds the most
  // repeated blocks. Deliberately not pinned to a class name — Wix ships
  // several versions of this table and a pinned selector that matches nothing
  // is indistinguishable from an empty list.
  const collect = () => {
    const cands = [...document.querySelectorAll('[role="row"], tr, li')]
      .filter(el => {
        const t = (el.innerText || '').trim();
        return t.length > 30 && t.length < 2000;
      });
    for (const el of cands) {
      const text = (el.innerText || '').trim();
      if (!rows.has(text)) rows.set(text, { text });
    }
  };

  // A row is only interesting if it names a product. The Product column is the
  // last thing in the row's text, and every product in this catalogue says
  // "tablet", "powder" or a milligram figure — so this counts what has actually
  // been collected rather than how many blocks were seen, which is the number
  // the first version reported and the reason a one-page run looked complete.
  const productish = t => /\n\s*\d+\s*mg .*(tablet|powder)|\n\s*\d+% pure/i.test(t);
  const useful = () => [...rows.keys()].filter(productish).length;

  window.__wixRows = null;
  window.__saveRows = () => {
    const payload = {
      grabbedAt: new Date().toISOString(),
      count: rows.size,
      withProduct: useful(),
      // Verbatim. Parsed on my side against the reviews already captured, so a
      // wrong guess at the column layout costs a re-parse here rather than a
      // review attributed to the wrong product.
      rows: [...rows.values()].map(r => r.text),
    };
    window.__wixRows = payload;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)],
                                          { type: 'application/json' }));
    a.download = 'wix-review-products.json';
    document.body.appendChild(a); a.click(); a.remove();
    console.log(`saved — ${payload.withProduct} review rows`);
    return payload.withProduct;
  };

  // Watch rather than drive. Re-reading on a timer means a page change, a
  // scroll and a filter all look the same to it, so nothing has to be taught
  // how this table paginates.
  collect();
  console.log(`watching — ${useful()} review rows so far. Click through the pages.`);
  let last = useful();
  const tick = setInterval(() => {
    collect();
    const n = useful();
    if (n !== last) { last = n; console.log(`  ${n} review rows`); }
  }, 700);

  // Five minutes, then save whatever there is. A run that ends with nothing
  // saved because the person was still reading is worse than one saved early —
  // `__saveRows()` can always be called again afterwards and overwrites nothing.
  await sleep(5 * 60 * 1000);
  clearInterval(tick);
  collect();
  console.log('\n⏱  five minutes up — saving.');
  const n = window.__saveRows();
  console.log(`\n✅ ${n} review rows. There are 135 in total, but only 11 products`);
  console.log('   are still unidentified — send this as soon as the count stops');
  console.log('   climbing. Run __saveRows() again any time to re-save.');
})();
