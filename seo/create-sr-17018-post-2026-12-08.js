/**
 * Create the blog post /blog/sr-17018 (new page, "sr-17018" 320 + "sr17018" 210
 * est. Canadian searches a month; no Canadian store has an explainer on page one).
 *
 * Sign in at https://7ohyea.ca/admin, open the console on that page, paste this
 * file, read the dry-run table, then re-paste with APPLY = true. The token is read
 * from sessionStorage and never leaves the browser. Skips if a post with this id
 * already exists. Creates it PUBLISHED; set published to false below to review first.
 *
 * Before you apply, check the three citations (Grim 2019, Fritzwanker 2021,
 * Singleton 2024) in PubMed Central: they were taken from search-result summaries,
 * not from the papers. The post makes no testing claim and no legal-status claim
 * for SR-17018, because the site has a source for neither.
 */
const APPLY = false;
const POST = {"id": "sr-17018", "title": "SR-17018: What It Is, Research Background and Canadian Supply", "cat": "General", "read_time": "3 min", "date_label": "Dec 2026", "tone": "t2", "excerpt": "What SR-17018 is, what published research reports about it, and how Canadian labs source it as reference material. Research use only.", "body": "<p><strong>SR-17018 (also written SR17018 or SR-17) is a synthetic research compound that published studies describe as a G protein-biased µ-opioid receptor agonist.</strong> It is a different compound from 7-hydroxymitragynine and from mitragynine, and it is not a kratom alkaloid. This page covers what it is, what the published literature reports, and how Canadian labs source it as reference material. Everything 7ohyea sells is for research and analytical use only.</p><h2>What is SR-17018?</h2><p>SR-17018 is a small-molecule research compound with CAS number 2134602-45-0. Suppliers and the literature classify it as a µ-opioid receptor (MOR) agonist. It is made synthetically, so it is not related to 7-OH by origin. The table shows where it sits next to the other two compounds 7ohyea carries.</p><div class=\"table-scroll\"><table><tbody><tr><td><p>Compound</p></td><td><p>Origin</p></td></tr><tr><td><p>7-hydroxymitragynine (7-OH)</p></td><td><p>Kratom alkaloid</p></td></tr><tr><td><p>MGM-15</p></td><td><p>Semi-synthetic derivative of 7-OH (<a href=\"/blog/mgm-15-vs-7oh\">MGM-15 vs 7-OH</a>)</p></td></tr><tr><td><p>SR-17018</p></td><td><p>Synthetic research compound, not a kratom alkaloid</p></td></tr></tbody></table></div><h2>What does the published research report?</h2><p>Most published work treats SR-17018 as a tool compound for studying how µ-opioid receptors signal. Three papers a lab will meet early:</p><ul><li><strong>Grim et al., 2019:</strong> describes SR-17018 as a G protein signaling-biased agonist at the µ-opioid receptor.</li><li><strong>Fritzwanker et al., 2021:</strong> describes atypical µ-opioid receptor phosphorylation stimulated by SR-17018.</li><li><strong>Singleton et al., 2024:</strong> reports SR-17018 as a high-efficacy activator of G-protein signalling with limited capacity to recruit β-arrestin2.</li></ul><p>Search each author and year in PubMed Central for the full text. This page summarizes findings and gives no guidance on use.</p><h2>What SR-17018 reference material does 7ohyea list?</h2><p>7ohyea lists two SR-17018 products, both packed and shipped from British Columbia:</p><ul><li><a href=\"/product/sr17018-orange-50\">50 mg SR17018 tablet, orange</a></li><li><a href=\"/product/powder-sr17018-99\">99% pure SR17018 powder</a>, sold by weight</li></ul><p>The 99% figure is the product’s listed purity. Both are sold for research use only and are not for human consumption. The full range is on the <a href=\"/sr-17018\">SR-17018 page</a>.</p><h2>How do Canadian labs order SR-17018 from 7ohyea?</h2><p>Orders ship within Canada only. They are packed and dispatched Monday to Friday from British Columbia, with a 2 PM Pacific cut-off for same-day dispatch. Parcels travel by Purolator Express with tracking, and the shipping cost is calculated at checkout from your postal code. Delivery time depends on the destination; the <a href=\"/shipping\">shipping page</a> has the details. You can pay by credit or debit card (Visa, Mastercard, Amex), Interac e-Transfer, or USDC. Before ordering any research compound, check the current schedules of the Controlled Drugs and Substances Act, since legal status can change.</p><h2>Key takeaways</h2><ul><li>SR-17018 is a synthetic µ-opioid receptor research compound, distinct from 7-OH, MGM-15 and mitragynine.</li><li>Published studies describe it as G protein-biased; the three papers above are the usual starting point.</li><li>7ohyea lists a 50 mg tablet and a 99% powder, for research use only, shipped within Canada.</li></ul>", "img": "", "featured": false, "published": true, "sort_order": 0};

(async () => {
  const key = sessionStorage.getItem('7oh_admin_key');
  if (!key) return console.error('Not signed in to /admin in this tab.');
  const res = await fetch('/api/admin/blog', { headers: { 'x-admin-key': key } });
  if (!res.ok) return console.error('GET /api/admin/blog failed:', res.status);
  const { posts } = await res.json();
  if (posts.some(p => (p.slug ?? p.id) === POST.id)) return console.log('Already exists: ' + POST.id + '. Nothing to do.');
  console.table([{ id: POST.id, title: POST.title, titleChars: POST.title.length, excerptChars: POST.excerpt.length, bodyChars: POST.body.length, published: POST.published }]);
  if (!APPLY) return console.log('%cDRY RUN - nothing written. Set APPLY = true to create the post.', 'color:#b45309;font-weight:bold');
  const r = await fetch('/api/admin/blog', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-admin-key': key },
    body: JSON.stringify(POST),
  });
  console.log(r.ok ? '%cCreated /blog/' + POST.id : '%cFAILED ' + r.status + ' ' + (await r.text()).slice(0, 200), 'font-weight:bold');
})();
