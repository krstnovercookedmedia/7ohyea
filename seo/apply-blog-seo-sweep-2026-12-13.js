/* 7OHYEA — blog changes from the 2026-12-13 SEO sweep (4 posts, partial PATCH).
 *
 *  1. mgm-15-vs-7oh   APPENDS a "Where to buy in Canada" block (links only: /mgm-15,
 *                     /product/cherry-30, /7oh-powder, /tablets-vs-powder). Nothing existing is edited.
 *  2. buy-7oh-in-canada-a-complete-guide-…  excerpt only (it is the search snippet).
 *  3. 7oh-vs-7-hydroxymitragynine           excerpt only (drops the "potency" wording).
 *  4. can-you-order-7oh-online-in-canada-…  title, excerpt, read_time, body (replaces the
 *                     "aromatherapy" copy). [CONFIRM] before applying: the CDSA status line and the
 *                     Health Canada sentence (both copied from /legality as of 2026-12-07).
 *
 * Slugs, dates and published flags are never sent. Titles of posts 2 and 3 are NOT changed:
 * their search titles come from BLOG_SEO_TITLES in code.
 *
 * HOW TO RUN: sign in at https://7ohyea.ca/admin, open the console on that tab, paste this file.
 * It does a DRY RUN: downloads a JSON backup of the posts it would touch, prints each change.
 * To apply, change the first line to APPLY = true and paste again.
 * Each change only applies if the live post still matches its "gate" (edited since => skipped).
 */
const APPLY = false;
const CHANGES = [
 {
  "slug": "mgm-15-vs-7oh",
  "mode": "append",
  "gateAbsent": "seo-buy-block",
  "append": "<!-- seo-buy-block -->\n<h2>Where to buy in Canada</h2>\n<p>If you are looking for the materials compared in this article, see <a href=\"/mgm-15\">MGM-15 tablets and powder</a>, the <a href=\"/product/cherry-30\">30 mg MGM-15 tablet</a> and <a href=\"/7oh-powder\">7OH powder</a>. Orders ship tracked from British Columbia to Canadian addresses only, for laboratory and research use only, to customers 19 or older. Not sure which format you need? Read <a href=\"/tablets-vs-powder\">tablets vs powder</a>.</p>\n"
 },
 {
  "slug": "buy-7oh-in-canada-a-complete-guide-to-research-grade7-hydroxymitragynine",
  "gateExcerptStarts": "As interest in advanced alkaloid research",
  "fields": {
   "excerpt": "What to check before you buy 7-OH in Canada: tablets or powder, how the powder is tested, and tracked shipping from BC. Research use only."
  }
 },
 {
  "slug": "7oh-vs-7-hydroxymitragynine",
  "gateExcerptIncludes": "potency",
  "fields": {
   "excerpt": "7-OH and 7-hydroxymitragynine are the same molecule. How the names are used, how it relates to mitragynine, and where Canadian and US rules differ."
  }
 },
 {
  "slug": "can-you-order-7oh-online-in-canada-right-now-a-2026-legal-and-safety-guide",
  "gateBodyIncludes": "aromatherapy",
  "fields": {
   "title": "Can You Buy 7OH in Canada? (Updated December 2026)",
   "excerpt": "7-OH is not listed under Canada’s CDSA as of our last check. What to check before you order online in Canada, and how shipping works.",
   "read_time": "4 min",
   "body": "<h2>The short answer</h2>\n<p>As of our last check, 7-hydroxymitragynine (7-OH) is not listed in the schedules of Canada&rsquo;s Controlled Drugs and Substances Act (CDSA), and Canadian suppliers sell it online for laboratory and analytical use. That is not the same as approval: Health Canada has not authorized any kratom-containing product for sale for human use.</p>\n<p>For the current Canadian position, with sources, see our <a href=\"/legality\">legality page</a>.</p>\n<h2>Who can order</h2>\n<ul>\n<li><p>You must be 19 or older.</p></li>\n<li><p>Provincial rules can differ and can change, so check where you are.</p></li>\n<li><p>Everything is supplied for laboratory and analytical work, not for human consumption.</p></li>\n</ul>\n<h2>What to check before you order anywhere</h2>\n<ul>\n<li><p><strong>Where it ships from.</strong> A Canadian origin keeps shipping domestic, with no customs wait, no border fee and no USD exchange. We ship from British Columbia to Canadian addresses only.</p></li>\n<li><p><strong>What is actually tested.</strong> Ask whether the testing covers the powder or the finished tablet. Our 7OH, MGM-15 and mitragynine powders are sent to a third-party lab; the tablets are pressed from that powder and are not tested separately. The powder&rsquo;s certificate of analysis is available by email on request.</p></li>\n<li><p><strong>Price per weight or per tablet.</strong> A powder price is for a stated weight and a tablet price is for one tablet, so compare like with like. Current formats and prices are on the <a href=\"/shop\">shop page</a>, because the catalogue changes.</p></li>\n<li><p><strong>Dispatch and returns.</strong> Check the cutoff time and the return terms. Ours are on the <a href=\"/shipping\">shipping page</a>.</p></li>\n<li><p><strong>Claims that go too far.</strong> A supplier making health claims about a kratom-derived compound is not one to buy from. We make none.</p></li>\n</ul>\n<p>Our <a href=\"/compare-7oh-suppliers\">supplier checklist</a> sets these questions out in a table, and <a href=\"/tablets-vs-powder\">tablets vs powder</a> explains the two formats.</p>\n<h2>Does the US news change anything here?</h2>\n<p>No. US scheduling is United States federal law and does not change Canadian law, which is set by the CDSA. We ship within Canada only. The timeline is in <a href=\"/blog/7oh-ban-status-usa-canada-november-2026\">Is 7-OH being banned?</a></p>\n<h2>How ordering works here</h2>\n<p>Orders placed before 2:00 PM PT on a business day are dispatched the same day; after that they go out the next business day, and there is no dispatch at weekends. Orders ship tracked in plain packaging, and most Canadian addresses receive them within 2&ndash;4 business days. Those are carrier estimates, not guarantees. Full details are on the <a href=\"/shipping\">shipping page</a>, and if you are not near a major city, <a href=\"/7oh-near-me\">7OH near me</a> explains how delivery works.</p>\n<h2>Frequently asked questions</h2>\n<h3>Is there a minimum age?</h3>\n<p>Yes, 19. The site asks you to confirm you are 19 or older.</p>\n<h3>Do you ship to the United States?</h3>\n<p>No. Canadian addresses only.</p>\n<h3>Can I use it for therapeutic purposes?</h3>\n<p>No. Everything is supplied for laboratory and analytical use only, not for human consumption, and we make no health claims.</p>\n<p><a href=\"/shop\">Browse 7OH tablets and powders</a>. Pressed in British Columbia, shipped within Canada only, for laboratory and analytical use.</p>\n"
  }
 }
];

(async () => {
  const key = sessionStorage.getItem('7oh_admin_key');
  if (!key) return console.error('Not signed in to /admin in this tab.');
  const res = await fetch('/api/admin/blog', { headers: { 'x-admin-key': key } });
  if (!res.ok) return console.error('GET /api/admin/blog failed:', res.status);
  const { posts } = await res.json();
  const todo = [], rows = [];
  for (const c of CHANGES) {
    const p = posts.find(x => (x.slug ?? x.id) === c.slug);
    let status = 'will update', fields = null;
    if (!p) status = 'SKIP: not found';
    else if (c.mode === 'append') {
      if ((p.body || '').includes(c.gateAbsent)) status = 'already applied';
      else fields = { body: (p.body || '').replace(/\s*$/, '\n') + c.append };
    } else {
      if (c.gateExcerptStarts && !(p.excerpt || '').startsWith(c.gateExcerptStarts)) status = 'SKIP: excerpt edited since';
      else if (c.gateExcerptIncludes && !(p.excerpt || '').includes(c.gateExcerptIncludes)) status = 'SKIP: excerpt edited since';
      else if (c.gateBodyIncludes && !(p.body || '').includes(c.gateBodyIncludes)) status = 'SKIP: body edited since';
      else fields = { ...c.fields };
    }
    if (fields) todo.push({ p, fields });
    rows.push({ slug: c.slug, status, fields: fields ? Object.keys(fields).join(', ') : '' });
  }
  console.table(rows);
  for (const { p, fields } of todo) {
    for (const [k, v] of Object.entries(fields))
      console.log('%c' + (p.slug ?? p.id) + ' · ' + k, 'font-weight:bold',
        '\n  FROM: ' + String(p[k] ?? '').slice(0, 200).replace(/\n/g, ' ') + '\n  TO:   ' + String(v).slice(-(k === 'body' && fields.body.length > 400 && CHANGES.find(c => c.slug === (p.slug ?? p.id)).mode === 'append' ? 420 : 200)).replace(/\n/g, ' '));
  }
  if (todo.length) {
    const blob = new Blob([JSON.stringify(todo.map(t => t.p), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'blog-backup-before-seo-sweep-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    console.log('Backup of ' + todo.length + ' post(s) downloaded.');
  }
  if (!APPLY) return console.log('%cDRY RUN - nothing written. Set APPLY = true to apply.', 'color:#b45309;font-weight:bold');
  for (const { p, fields } of todo) {
    const r = await fetch('/api/admin/blog', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'x-admin-key': key },
      body: JSON.stringify({ id: p.id, ...fields }),
    });
    console.log((p.slug ?? p.id) + ': ' + (r.ok ? 'updated' : 'FAILED ' + r.status));
  }
})();
