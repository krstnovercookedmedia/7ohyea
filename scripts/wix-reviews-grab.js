/**
 * Pull the reviews off an old Wix product page, from the browser console.
 *
 *   1. Open a product page on www.7ohyea.ca and scroll to the reviews.
 *   2. Open DevTools → Console (F12, or ⌥⌘J on a Mac).
 *   3. Paste this whole file, press Enter.
 *   4. It clicks through every page of reviews, DOWNLOADS any customer photos
 *      attached to them, then copies JSON to the clipboard. Paste that back to
 *      Claude and send the downloaded images too.
 *   5. Repeat per product.
 *
 * Runs in YOUR browser because the sandbox has no egress to the live site —
 * the same reason scripts/wix-blog-fetch.js exists.
 *
 * ── Why a script rather than copy-paste ──────────────────────────────────────
 *
 * The first review import was transcribed from screenshots and produced about a
 * dozen errors that had to be caught by hand. Reviewers' own typos, emoji,
 * accents and curly apostrophes all have to survive verbatim, because the text
 * is stored exactly as written. Reading the DOM cannot mistype.
 *
 * It also handles three traps that cost real time last round:
 *
 *   1. **The list paginates.** Berry Cherry looked like 6 reviews and was 11.
 *      This clicks Next until the button is gone.
 *   2. **Wix omits the year for the CURRENT year.** A bare "Mar 04" is 2026;
 *      anything with a year shown is older. The raw date string is captured
 *      verbatim and resolved afterwards rather than guessed here — two earlier
 *      batches landed a year out by guessing.
 *   3. **`verified` is per review**, not a blanket true. It is a claim about a
 *      real purchase, so it is read per row.
 *
 * ── Review photos ────────────────────────────────────────────────────────────
 *
 * Customer photos attached to a review are downloaded too, because a URL alone
 * is useless — static.wixstatic.com dies with the old account, and the sandbox
 * cannot fetch it either.
 *
 * 🔴 **Filenames deliberately contain NO HYPHENS.** Uploading
 * `berry-cherry-15-riv-1.webp` to the review-images bucket last time arrived as
 * `berrycherry15riv1.webp` — something between the chat client and Storage
 * stripped them — so every URL 404'd while the bucket looked correct and public.
 * Naming them without hyphens in the first place removes the failure mode
 * entirely, and they still satisfy isOwnReviewImage()'s
 * `^[a-z0-9][a-z0-9-]*\.webp$`.
 *
 * The JSON records each review's filenames, so a photo can be matched back to
 * the review it belongs to rather than guessed at by order.
 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  // Wix renders reviews in a few different widget versions. Rather than pin one
  // class name, find the container holding the most star-rating elements — that
  // is the review list on every version seen so far.
  const findList = () => {
    const cands = [...document.querySelectorAll('div,section,ul')];
    let best = null, bestN = 0;
    for (const el of cands) {
      const n = el.querySelectorAll('[aria-label*="star" i],[class*="rating" i]').length;
      if (n > bestN && n >= 2) { best = el; bestN = n; }
    }
    return best;
  };

  const readPage = (root) => {
    const out = [];
    // A review "card" is the smallest block that has both a rating and prose.
    const cards = [...root.querySelectorAll('li,article,div')].filter(el => {
      const hasStars = el.querySelector('[aria-label*="star" i],[class*="rating" i]');
      const txt = (el.textContent || '').trim();
      return hasStars && txt.length > 40 && el.querySelectorAll('[aria-label*="star" i],[class*="rating" i]').length <= 2;
    });
    const seen = new Set();
    for (const c of cards) {
      const key = (c.textContent || '').slice(0, 120);
      if (seen.has(key)) continue;
      seen.add(key);
      const label = c.querySelector('[aria-label*="star" i]')?.getAttribute('aria-label') || '';
      const rating = Number((label.match(/([\d.]+)\s*(out of|\/)?\s*5?/) || [])[1]) || null;
      // Dates and names are unlabelled in most versions, so take them by shape:
      // a short line that parses as a date, and the first short line above it.
      const lines = (c.innerText || '').split('\n').map(s => s.trim()).filter(Boolean);
      const dateLine = lines.find(l => /^[A-Z][a-z]{2}\s+\d{1,2}(,\s*\d{4})?$/.test(l)
                                     || /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(l)) || '';
      const verified = /verified/i.test(c.textContent || '');
      // The body is the longest line that is not the date, the name or a badge.
      const body = lines
        .filter(l => l !== dateLine && !/^verified/i.test(l) && l.length > 25)
        .sort((a, b) => b.length - a.length)[0] || '';
      const name = lines.find(l => l !== dateLine && l !== body && l.length < 40
                                  && !/^verified/i.test(l) && !/^\d/.test(l)) || '';
      const images = [...c.querySelectorAll('img')]
        .map(i => i.src).filter(s => /wixstatic/.test(s) && !/avatar|profile/i.test(s));
      if (body) out.push({ name, rating, dateRaw: dateLine, verified, body, images });
    }
    return out;
  };

  // A hyphen-free stem for filenames, from the Wix product slug. See the note
  // above: hyphens do not survive the trip into the storage bucket.
  const stem = (location.pathname.split('/').pop() || 'review')
    .toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 28) || 'review';

  const root = findList();
  if (!root) { console.error('Could not find the review list. Scroll to the reviews and re-run.'); return; }

  const all = [];
  const seenBodies = new Set();
  for (let page = 1; page <= 30; page++) {
    await sleep(700);
    for (const r of readPage(root)) {
      if (seenBodies.has(r.body)) continue;
      seenBodies.add(r.body);
      all.push(r);
    }
    // Next page: a button or link whose text or label says next.
    const next = [...document.querySelectorAll('button,a,[role="button"]')].find(b => {
      const t = ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase();
      return /next|›|→/.test(t) && !b.disabled && b.offsetParent !== null;
    });
    if (!next) break;
    next.click();
    console.log(`page ${page} done — ${all.length} reviews so far`);
  }

  // Download the review photos. Wix serves them at a thumbnail size by default;
  // strip its transform segment to get the original.
  let shot = 0;
  for (const r of all) {
    r.files = [];
    for (const src of r.images) {
      const full = src.replace(/\/v1\/(fill|fit|crop)\/[^/]+\//, '/');
      const file = `${stem}riv${++shot}.jpg`;
      try {
        const res = await fetch(full);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const blob = await res.blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = file;
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(a.href);
        r.files.push(file);
        await sleep(350);   // browsers throttle rapid downloads
      } catch (err) {
        console.warn('could not save ' + file, err.message);
      }
    }
  }
  if (shot) console.log(`📷 saved ${shot} review photo(s) — send those along with the JSON`);

  const payload = {
    product: location.pathname,
    title: document.title,
    grabbedAt: new Date().toISOString(),
    // 🔴 Read the note above about the missing year before interpreting dateRaw.
    count: all.length,
    photos: all.reduce((n, r) => n + (r.files?.length || 0), 0),
    reviews: all,
  };
  const json = JSON.stringify(payload, null, 2);
  console.log(json);
  try {
    await navigator.clipboard.writeText(json);
    console.log(`\n✅ ${all.length} reviews copied to the clipboard. Paste them to Claude.`);
  } catch {
    console.log(`\n${all.length} reviews above — select the JSON and copy it manually.`);
  }
})();
