/**
 * Read the PRODUCT column off the Wix reviews table, from the browser console.
 *
 *   1. Open  manage.wix.com → Customers & Leads → Reviews  (the Published tab).
 *   2. Open DevTools → Console (F12, or ⌥⌘J on a Mac).
 *   3. Paste this whole file, press Enter.
 *   4. Leave the tab alone. It pages through the list and downloads
 *      `wix-review-products.json`.
 *   5. Send me that file.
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

  const clickByText = re => {
    const el = [...document.querySelectorAll('button,a,[role="button"],[role="tab"]')]
      .find(b => {
        const t = ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || '')).trim();
        return re.test(t) && !b.disabled && b.offsetParent !== null;
      });
    if (el) { el.click(); return true; }
    return false;
  };

  let quiet = 0;
  for (let round = 1; round <= 60 && quiet < 3; round++) {
    const before = rows.size;
    collect();

    const advanced = clickByText(/^(next|load more|show more)$/i) || clickByText(/next page|›|→/i);
    if (!advanced) {
      const scroller = [...document.querySelectorAll('div')]
        .filter(d => d.scrollHeight > d.clientHeight + 200)
        .sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      else window.scrollTo(0, document.body.scrollHeight);
    }
    await sleep(1500);
    collect();
    quiet = rows.size > before ? 0 : quiet + 1;
    console.log(`round ${round} — ${rows.size} row blocks`);
  }

  const payload = {
    grabbedAt: new Date().toISOString(),
    count: rows.size,
    // Verbatim. Parsed on my side against the reviews already captured, so a
    // wrong guess at the column layout costs a re-parse here rather than a
    // review attributed to the wrong product.
    rows: [...rows.values()].map(r => r.text),
  };

  window.__wixRows = payload;
  window.__saveRows = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)],
                                          { type: 'application/json' }));
    a.download = 'wix-review-products.json';
    document.body.appendChild(a); a.click(); a.remove();
  };
  window.__saveRows();

  console.log(`\n✅ ${rows.size} row blocks captured. Expect noticeably more than 135 —`);
  console.log('   nested elements are picked up too, and the extras are discarded');
  console.log('   on my side by matching against the reviews already captured.');
  console.log('If the download was blocked, run  __saveRows()');
})();
