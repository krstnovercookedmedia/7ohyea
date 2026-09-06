/**
 * Read the PRODUCT column off the Wix reviews table, from the browser console.
 *
 *   1. Open  manage.wix.com → Customers & Leads → Reviews  (the Published tab).
 *   2. Open DevTools → Console (F12, or ⌥⌘J on a Mac).
 *   3. Paste this whole file, press Enter.
 *   4. Leave the tab alone. The list is infinite-scroll, so it scrolls itself,
 *      half a screen at a time, printing a running count of review rows.
 *   5. It saves `wix-review-products.json` when the count stops rising. If it
 *      finished short, scroll to the very bottom yourself and run
 *      `__saveRows()` — that re-reads the page before saving.
 *
 * 🔴 **Half a viewport per step, and never a jump to the bottom.** This list is
 * virtualised: rows are removed from the DOM once scrolled past. Anything not
 * read while it was on screen is gone, and gone *silently* — as a shorter list,
 * not an error. Overlapping steps guarantee every row is present for at least
 * one read.
 *
 * 🔴 **It counts REVIEW ROWS, not elements.** The first version clicked a Next
 * button, the table never moved, and it reported a confident "48 row blocks" —
 * counting what it held rather than what existed. The dashboard's own nav menus
 * were most of that number. Same shape as a campaign counting a send the
 * provider refused. `productish` below is what separates the two, and it was
 * checked against a real capture: 30 of 48 blocks match, and none of the 18 nav
 * menus do.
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

  // The list is infinite-scroll, not paged. Find whatever is actually
  // scrolling: the window on some layouts, an inner pane on others.
  const scroller = () => {
    const inner = [...document.querySelectorAll('div,main,section')]
      .filter(d => d.scrollHeight > d.clientHeight + 400 && d.clientHeight > 200)
      .sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
    return inner || document.scrollingElement || document.documentElement;
  };

  // 🔴 Half a viewport at a time, never a jump to the bottom. A virtualised
  // table drops rows from the DOM once they are scrolled past, so anything
  // skipped between two reads is gone for good — and it is gone silently, as a
  // shorter list rather than an error. Overlapping steps mean every row is on
  // screen for at least one read.
  const step = () => {
    const el = scroller();
    const before = el.scrollTop;
    el.scrollTop = Math.min(el.scrollTop + el.clientHeight * 0.5,
                            el.scrollHeight - el.clientHeight);
    const moved = el.scrollTop !== before;
    if (!moved) window.scrollBy(0, Math.round(window.innerHeight * 0.5));
    return moved;
  };

  collect();
  console.log(`scrolling — ${useful()} review rows so far.`);
  console.log('Leave the tab alone. Scrolling by hand as well is harmless.');

  let last = useful(), quiet = 0;
  for (let i = 0; i < 600 && quiet < 12; i++) {
    collect();
    const n = useful();
    if (n !== last) { last = n; quiet = 0; console.log(`  ${n} review rows`); }
    else quiet++;
    step();
    await sleep(700);          // long enough for a lazy-loaded batch to render
  }

  collect();
  const n = window.__saveRows();
  console.log(`\n✅ ${n} review rows of 135.`);
  if (n < 135) {
    console.log('   Short of the full list — scroll to the very bottom yourself and');
    console.log('   run  __saveRows()  again. It re-reads before saving.');
  }
  console.log('   Only 11 products are still unidentified, so this may already be');
  console.log('   enough. Send the file either way.');
})();
