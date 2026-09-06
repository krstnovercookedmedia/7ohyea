/**
 * Pull ALL the store reviews out of the Wix DASHBOARD, from the browser console.
 *
 *   1. Open  manage.wix.com → Customers & Leads → Reviews  (the Published tab).
 *   2. Open DevTools → Console (F12, or ⌥⌘J on a Mac).
 *   3. Paste this whole file, press Enter.
 *   4. Leave the tab alone. It pages through the whole list, downloads
 *      `wix-reviews.json`, and then the customer photos.
 *   5. Send me that JSON file and the photos.
 *
 * 🔴 The JSON is saved BEFORE the photos on purpose. A browser permits one
 * automatic download and blocks the rest behind a prompt, so with the photos
 * first the 33rd download — the only irreplaceable file — was the one refused.
 * It is also left on `window.__wixReviews`, so a blocked save is recovered with
 * `__saveReviews()` rather than another run.
 *
 * Runs in YOUR browser because the sandbox has no egress to Wix — the same
 * reason scripts/wix-blog-fetch.js and scripts/wix-reviews-grab.js exist.
 *
 * ── Why this and not scripts/wix-reviews-grab.js ─────────────────────────────
 *
 * That one scrapes the storefront widget, one product page at a time. This page
 * has every review in one list with the product named on each row, which is
 * both faster and less error-prone. It is also the only place the **Rejected**
 * ones are visible, so they can be deliberately left out rather than missed by
 * luck.
 *
 * ── Why it does NOT read the table ───────────────────────────────────────────
 *
 * 🔴 The body text in the table is TRUNCATED — "…was curious about 7oh. Was re…".
 * Anything read off the visible rows loses the end of every review, and the
 * damage is invisible: a clipped review still looks like a review. The publish
 * date is clipped too ("Sep 05" with no year — the same trap that landed two
 * earlier import batches a full year out).
 *
 * So this captures the JSON the page fetches **underneath** the table, which
 * carries the full body, the real timestamp, the verified flag and the media.
 * It patches `fetch`/`XMLHttpRequest` first, then makes the page re-query.
 *
 * ── Why it keeps the raw objects ─────────────────────────────────────────────
 *
 * I cannot see this page from here, so the field names below are a best guess at
 * Wix's shape. Every captured object is therefore included verbatim under `raw`
 * alongside my normalised reading of it. If a field lands in the wrong column,
 * it can be re-derived from `raw` without you having to run this again.
 *
 * ── Review photos ────────────────────────────────────────────────────────────
 *
 * 🔴 **Filenames deliberately contain NO HYPHENS.** Uploading
 * `berry-cherry-15-riv-1.webp` to the review-images bucket last time arrived as
 * `berrycherry15riv1.webp` — something between the chat client and Storage
 * stripped them — so every URL 404'd while the bucket looked correct and public.
 * Naming them without hyphens removes the failure mode rather than working
 * around it, and they still satisfy isOwnReviewImage()'s
 * `^[a-z0-9][a-z0-9-]*\.webp$`.
 */
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const seen = new Map();          // review id → captured object
  const payloads = [];             // every JSON body the page fetched

  // ── 1. Capture ─────────────────────────────────────────────────────────────
  // Record every JSON response. Deliberately not pinned to one endpoint: the
  // dashboard is a Wix-internal app and its URLs are not documented anywhere I
  // can read, so guessing one and getting it wrong would fail silently with an
  // empty result that looks exactly like "there are no reviews".

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    // .clone() matters — a body can only be read once, and consuming the real
    // one here would break the page we are driving.
    res.clone().json().then(j => payloads.push(j)).catch(() => {});
    return res;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (...args) {
    this.addEventListener('load', () => {
      try { payloads.push(JSON.parse(this.responseText)); } catch {}
    });
    return origOpen.apply(this, args);
  };

  const restore = () => {
    window.fetch = origFetch;
    XMLHttpRequest.prototype.open = origOpen;
    XMLHttpRequest.prototype.send = origSend;
  };

  // ── 2. Recognise a review ──────────────────────────────────────────────────
  // A rating between 1 and 5 next to some prose is the shape, wherever it sits
  // in the envelope. Walks everything rather than assuming a `reviews: []` key.

  const num = v => (typeof v === 'number' && v >= 1 && v <= 5 ? v : null);
  const ratingOf = o =>
    num(o.rating) ?? num(o.content?.rating) ?? num(o.starRating) ?? num(o.score);
  const bodyOf = o =>
    o.content?.body ?? o.body ?? o.content?.description ?? o.description ??
    o.text ?? o.comment ?? '';

  const looksLikeReview = o => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    if (ratingOf(o) === null) return false;
    const b = bodyOf(o);
    const t = o.content?.title ?? o.title ?? '';
    return (typeof b === 'string' && b.length > 0) || (typeof t === 'string' && t.length > 0);
  };

  const walk = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 12) return;
    if (Array.isArray(node)) { node.forEach(n => walk(n, depth + 1)); return; }
    if (looksLikeReview(node)) {
      const id = node.id ?? node.reviewId ?? node._id ??
                 JSON.stringify([node.author, bodyOf(node)]).slice(0, 200);
      if (!seen.has(id)) seen.set(id, node);
    }
    for (const v of Object.values(node)) walk(v, depth + 1);
  };

  // ── 3. Make it re-query, then page ─────────────────────────────────────────
  // The first page was fetched before the patch was installed, so it has to be
  // asked for again. Clicking the Published tab is the least destructive way.

  const clickByText = re => {
    const el = [...document.querySelectorAll('button,a,[role="button"],[role="tab"]')]
      .find(b => {
        const t = ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || '')).trim();
        return re.test(t) && !b.disabled && b.offsetParent !== null;
      });
    if (el) { el.click(); return true; }
    return false;
  };

  clickByText(/^Published/i);
  await sleep(2500);

  let quiet = 0;
  for (let round = 1; round <= 60 && quiet < 3; round++) {
    const before = seen.size;
    payloads.splice(0).forEach(p => walk(p));

    // Three shapes of "more", because Wix has shipped all of them: a numbered
    // pager, a Load more button, and plain infinite scroll.
    const advanced =
      clickByText(/^(next|load more|show more)$/i) ||
      clickByText(/next page|›|→/i);
    if (!advanced) {
      const scroller = [...document.querySelectorAll('div')]
        .filter(d => d.scrollHeight > d.clientHeight + 200)
        .sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      else window.scrollTo(0, document.body.scrollHeight);
    }

    await sleep(1600);
    payloads.splice(0).forEach(p => walk(p));
    quiet = seen.size > before ? 0 : quiet + 1;
    console.log(`round ${round} — ${seen.size} reviews captured`);
  }
  restore();

  const all = [...seen.values()];
  if (!all.length) {
    console.error(
      'Captured nothing. The page may not have re-queried. Reload the Reviews ' +
      'page, paste this again, and click through the pages by hand while it runs.'
    );
    return;
  }

  // ── 4. Normalise ───────────────────────────────────────────────────────────
  // Best-effort. `raw` below is the safety net — see the header.

  const wixMedia = m => {
    if (!m) return null;
    const u = typeof m === 'string' ? m : (m.url ?? m.image?.url ?? m.src ?? m.id ?? '');
    if (!u) return null;
    if (/^https?:\/\//.test(u)) return u;
    // wix:image://v1/<file>~mv2.jpg/name#w=..  →  static.wixstatic.com/media/<file>
    const m2 = String(u).match(/wix:image:\/\/v1\/([^/]+)/);
    return m2 ? `https://static.wixstatic.com/media/${m2[1]}` : null;
  };

  const rows = all.map(o => {
    const media = (o.content?.media ?? o.media ?? o.images ?? [])
      .map(wixMedia).filter(Boolean);
    return {
      wixId:     o.id ?? o.reviewId ?? o._id ?? null,
      product:   o.entityId ?? o.productId ?? o.product?.name ?? o.productName ?? null,
      name:      o.author?.authorName ?? o.author?.name ?? o.authorName ?? o.name ?? '',
      rating:    ratingOf(o),
      title:     o.content?.title ?? o.title ?? '',
      body:      bodyOf(o),
      // The full timestamp, not the "Sep 05" on screen. Read the header note
      // about the missing year before trusting anything shorter than this.
      createdAt: o.createdDate ?? o.createdAt ?? o.dateCreated ?? o._createdDate ?? null,
      verified:  o.verified ?? o.verifiedBuyer ?? o.content?.verified ?? null,
      status:    o.moderation?.moderationStatus ?? o.moderationStatus ?? o.status ?? null,
      reply:     o.reply?.message ?? o.reply?.content?.body ?? null,
      replyAt:   o.reply?.createdDate ?? null,
      images:    media,
      files:     [],
      raw:       o,
    };
  });

  // ── 5. Hand over the JSON FIRST ────────────────────────────────────────────
  // 🔴 Before the photos, and that ordering is the whole point. A browser
  // allows one automatic download and then blocks the rest behind a permission
  // prompt. With the photos going first, 32 of them spent that allowance and
  // the JSON — the only irreplaceable part, and the only one that cannot be
  // re-derived — was the file that got blocked. The console still reported
  // success, because a download is counted when the click fires, not when the
  // file lands.
  //
  // It is also stashed on `window` and re-downloadable by hand, so a blocked
  // save costs a one-line command rather than another run through the list.
  const payload = {
    grabbedAt: new Date().toISOString(),
    count: rows.length,
    byStatus: rows.reduce((m, r) => (m[r.status ?? 'unknown'] = (m[r.status ?? 'unknown'] || 0) + 1, m), {}),
    reviews: rows,
  };

  const save = (name, blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };

  window.__wixReviews = payload;
  window.__saveReviews = () =>
    save('wix-reviews.json', new Blob([JSON.stringify(window.__wixReviews, null, 2)],
                                      { type: 'application/json' }));
  window.__saveReviews();

  console.log(`\n✅ ${rows.length} reviews. wix-reviews.json should be downloading.`);
  console.log('   If the browser blocked it, allow downloads for this site and run:');
  console.log('       __saveReviews()');
  console.log('   The data stays in memory as __wixReviews until you leave the page.');
  console.log(payload.byStatus);

  // ── 6. Photos ──────────────────────────────────────────────────────────────
  // After the JSON, deliberately. These are the downloads a browser is most
  // likely to refuse, and losing one costs a photo rather than the batch.
  let shot = 0;
  for (const r of rows) {
    for (const src of r.images) {
      // Wix serves a thumbnail by default; strip the transform to get the original.
      const full = src.replace(/\/v1\/(fill|fit|crop)\/[^/]+\//, '/');
      const file = `wixriv${++shot}.jpg`;
      try {
        const res = await origFetch(full);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        save(file, await res.blob());
        r.files.push(file);
        await sleep(350);            // browsers throttle rapid downloads
      } catch (err) {
        console.warn('could not save ' + file, err.message);
      }
    }
  }

  // The filenames are only known after the photos are named, so the JSON is
  // refreshed and re-offered. Nothing is lost if this second save is blocked —
  // the first copy already carries the review text, and the photo URLs are in
  // it either way.
  payload.photos = shot;
  console.log(`\n📷 ${shot} photo(s). Re-saving the JSON with the filenames in it.`);
  window.__saveReviews();
  console.log('   If either download was blocked, allow downloads and run __saveReviews().');
})();
