/**
 * 301s from the old Wix site's URLs to their equivalents here.
 *
 * ## What this is and isn't
 *
 * This is a **platform migration on the same domain**, not a domain migration.
 * `7ohyea.ca` stays `7ohyea.ca`; only the software behind it changes. That
 * matters, because the domain keeps whatever authority it has built up — the
 * risk is confined to individual URLs that used to rank and would now 404.
 *
 * A 404 on a previously-indexed URL loses that page's accumulated signals
 * outright. A 301 passes them to the replacement. So every old URL that has
 * impressions in Search Console needs a line here, and the ones with none can
 * be left to fall through.
 *
 * ## Filling this in
 *
 * The pattern rules at the bottom are shaped like Wix's standard URL layout and
 * are safe to ship as they stand, but they are guesses at the *shape*, not at
 * the content. The real list comes from, in order of usefulness:
 *
 *   1. **Search Console → Pages** on the existing property. This is the only
 *      source that says which URLs Google actually indexed and which of those
 *      earn impressions. Sort by impressions and work down; a URL with none is
 *      not worth a redirect.
 *   2. `https://www.7ohyea.ca/sitemap.xml` — Wix generates it automatically.
 *      Complete, but undifferentiated: it lists pages nobody has ever visited
 *      alongside the ones that matter.
 *   3. A crawl, if the sitemap is stale.
 *
 * ## Rules
 *
 * - `permanent: true` emits a 308 (the modern 301). Use it unless the move is
 *   genuinely temporary — search engines cache these hard, and undoing one is
 *   slow.
 * - Redirect to the **closest equivalent page**, not the homepage. Google treats
 *   a mass redirect to `/` as a soft 404 and passes nothing. If there is no real
 *   equivalent, the section index is a better answer than the homepage.
 * - Never chain: `a → b → c` loses signal at each hop and Next will not collapse
 *   them for you. Point `a` and `b` both at `c`.
 * - Redirects are matched **in order**, so exact paths must precede patterns.
 */

import { SITE_URL } from './seo';

export type Redirect = { source: string; destination: string; permanent: boolean };

/**
 * Exact old → new pairs.
 *
 * A redirect pointing at the wrong page is worse than none, because it silently
 * sends both the visitor and the crawler somewhere irrelevant while looking like
 * it works. So nothing goes in here on a hunch — every entry below is a URL
 * observed in Google's index, and the one mapping made by inference says so.
 */
/**
 * Products that exist in the catalogue but are switched OFF in the database
 * (`active = false`), as of 2026-09-06. The owner turned these off deliberately.
 *
 * 🔴 WHY THIS LIST EXISTS. An inactive product is dropped by `getProducts()`,
 * so `/product/<id>` renders "This product isn't available" — and seven exact
 * redirects were pointing straight at those pages. Those are URLs Google
 * already ranks: a 308 into a dead page is worse than no redirect at all,
 * because it spends the ranking on nothing. They go to `/shop` instead, which
 * is a real page with the whole range on it.
 *
 * ⚠️ `redirects.test.ts` cannot check this for itself. It asserts every
 * `/product/<id>` destination is a real product, and these ARE real products —
 * they are just switched off, which lives in the database and not in the code.
 * So the list is maintained by hand and the test reads it.
 *
 * TO PUT ONE BACK: set `active = true` on the row, delete the id from here, and
 * repoint its redirect at `/product/<id>`. The test will tell you if you do one
 * and forget the other.
 */
export const RETIRED_PRODUCT_IDS = [
  'lime-30',
  'mixed-berry-30',
  'powder-7oh-93',
  'powder-mit-95',
  'powder-7oh-83',
  // 🔴 Added 2026-09-12. It is `active = false` in the database and was not in
  // this list, which is the half of the drift that costs nothing today only by
  // luck: no Wix URL maps to the 90% powder, so there was no redirect aimed at
  // a dead page. It is listed anyway, because the value of this list is that it
  // is TRUE — the next person to add a redirect for a powder reads it.
  'powder-7oh-90',
  // 🔴 Added back 2026-10-11, having been REMOVED from this list on 2026-09-12
  // when it was switched on. It is off again — measured off the live deployment,
  // not inferred: `/product/ice-berry-30` served `<title>Product not found` with
  // no JSON-LD and no canonical, and a database outage could not produce that
  // (`rowsOrFallback` would fall back to `PRODUCTS`, which contains this id, and
  // the page would render). So the drift this list warns about has now happened
  // in BOTH directions on the same product, eleven days apart.
  //
  // ⚠️ Its Wix URL carries 82 impressions and was 308ing into that dead page —
  // the exact failure the note above calls "worse than no redirect", because it
  // spends the ranking on nothing. Repointed at `/shop` in the same edit.
  'ice-berry-30',
  // 🔴 These four were found by `/api/cron/redirect-watch` on its SECOND run —
  // 2026-10-13, the day after it shipped — and that is the whole justification
  // for building it rather than fixing instances. Two of them (`mojito-15`,
  // `fruit-punch-50`) an external SEO crawl had already named; **the other two
  // nobody knew about**, and one carries 57 impressions.
  //
  // 🔑 `fullspectrum-lemonade-15` is the SECOND product to drift in both
  // directions, after `ice-berry-30` — switched back ON 2026-09-12 and its
  // redirect repointed at the product, off again now, with nothing moved back.
  // So the rate this list goes stale at is not one product being forgetful: it
  // is the ordinary consequence of `active` living in the database while the
  // map lives in code, and the cron is the only thing that sees it.
  //
  // ⚠️ `wild-berry-50` has no impressions yet but IS indexed, which is exactly
  // the case the Search Console exports cannot show — see the crawl note on its
  // redirect below. An indexed URL 308ing into "This product isn't available"
  // spends a ranking that was still being earned.
  //
  // ⏭️ The owner has NOT yet said whether these four are meant to be off. They
  // are listed here because a 308 to `/shop` is strictly better than a 308 into
  // a dead page either way, and because it is reversible in one line: set
  // `active = true`, delete the id, repoint the redirect at the product.
  'mojito-15',
  'wild-berry-50',
  'fruit-punch-50',
  'fullspectrum-lemonade-15',
  // 🔴 Added 2026-11-25. Switched off in /admin (it is absent from the live
  // catalogue, not merely at stock 0), while its Wix URL — 186 impressions, 26
  // clicks, the best-performing mitragynine page — was still 308ing straight
  // into "Product not found". Found by the sprint audit, not by the cron.
  // ⏭️ If it is only SOLD OUT, the better answer is `active = true` with stock
  // 0: the page then stays live showing "Out of stock" with OutOfStock schema,
  // and this line and its redirect move back.
  'lemon-mit-100',
  // 🔴 Added 2026-11-27, read DIRECTLY FROM THE DATABASE rather than inferred
  // — the Supabase connector reached this project for the first time since
  // 2026-08-15, and a full outer join of `products.active` against this list
  // is what found them. `fullspectrum-mint-15` is the costly one: its Wix URL
  // (35 impressions) was still pointing at `/product/fullspectrum-mint-15`,
  // which is a dead page, so the ranking was being spent on nothing.
  //
  // 🔑 `/api/cron/redirect-watch` HAD been reporting it: `seo.redirect.drift`,
  // **27 occurrences**, first seen 2026-10-12, still firing at 15:00 today.
  // The detector worked perfectly for six weeks and nobody acted on the mail.
  // That is worth more than the fix — a check whose alert goes unread is the
  // same as no check, and this file's own standing rule about a
  // permanently-red pipeline applies to an inbox too.
  'fullspectrum-mint-15',
  // These two are off in the database and were simply unlisted. They cost
  // nothing today — both their Wix URLs already point at `/shop` — but the
  // value of this list is that it is TRUE, since it is what the next person
  // adding a redirect for a powder reads.
  'powder-7oh-fullspectrum-65',
  'powder-mit-fullspectrum-43',
] as const;

/*
 * 🔴 Read against the live database 2026-09-12, and it had drifted BOTH WAYS.
 * This is the failure the note above predicts, so it is worth recording what it
 * actually looked like rather than just correcting it.
 *
 * `orange-50`, `ice-berry-30` and `fullspectrum-lemonade-15` were switched back
 * ON in /admin and left in this list. So three products were live on the shop
 * while the Wix URLs that rank for them — 82 and 57 impressions on two of them
 * — were still being 308'd to `/shop`. Not a broken page: a ranking landing on
 * a category listing instead of the product it was earned by, which is the
 * quieter half of the same loss the list exists to prevent.
 *
 * Meanwhile `powder-7oh-90` was switched OFF and never added.
 *
 * ⚠️ And `ice-berry-30` went off again before 2026-10-11 without coming back
 * here, so one product has now drifted in both directions within a month. Read
 * that as the rate this list goes stale at, not as a one-off.
 *
 * 🔑 NOTHING COULD HAVE CAUGHT EITHER. `active` lives in the database, the
 * sandbox cannot read it, and the test can only check this list against itself.
 * The only mechanism is somebody running the query below — so run it whenever a
 * product is switched on or off, and whenever a session has database access:
 *
 *   select id, active from public.products where not active order by id;
 *
 * Every row it returns belongs here, and nothing else does.
 */

export const EXACT_REDIRECTS: Redirect[] = [
  // Harvested from the URLs Google currently has indexed for www.7ohyea.ca, by
  // searching for them — the site itself is unreachable from the dev sandbox.
  // That makes this list *real but not provably complete*: it covers what
  // surfaces in results, which correlates with what ranks but isn't the same
  // set. The Search Console export above is still the job that finishes this.
  //
  // Wix's slugs are keyword-stuffed and bear no relation to ours, so none of
  // these could be derived — each one is a URL that would otherwise fall to the
  // /product-page/:slug fallback and land on the shop instead of the product a
  // visitor searched for.
  { source: '/product-page/buy-7oh-canada-50mg-tablet-orange', destination: '/product/orange-50', permanent: true },              // orange-50 is back on sale
  { source: '/product-page/buy-7oh-canada-30mg-strawberry-lime-tablet', destination: '/product/strawberry-lime-30', permanent: true },
  { source: '/product-page/buy-7oh-tablets-canada-30mg-lime', destination: '/shop', permanent: true },          // lime-30 retired
  // Wix's original slug for the same Lime tablet, from before the page was
  // renamed. Still indexed, so both have to be honoured.
  { source: '/product-page/buy-7oh-tablets-canada', destination: '/shop', permanent: true },                    // lime-30 retired
  { source: '/product-page/buy-30mg-mgm15-tablet-cherry', destination: '/product/cherry-30', permanent: true },
  // ✅ "Mixed Berry" on the old site. This pointed at Ice Berry by inference from
  // the name, flagged as needing confirmation — and the Wix catalogue export
  // (2026-09-05) settled it the other way: **Mixed Berry and Ice Berry are two
  // distinct products**, both in the export. Mixed Berry was added here, so this
  // now goes to the actual product rather than to its nearest-sounding neighbour.
  { source: '/product-page/7oh-30mg-single-tablet-assorted-fruit-flavors', destination: '/shop', permanent: true }, // mixed-berry-30 retired

  // ── From Search Console, 2026-09-02 ──────────────────────────────────────
  //
  // Everything below was read off the real exports (Performance → Pages, 12
  // months, plus Indexing → Pages) rather than guessed. Numbers in the comments
  // are impressions/clicks from that export, so a future reader can judge what
  // an entry is worth without re-exporting.
  //
  // Products that still exist here. Each of these was landing on /shop via the
  // /product-page/:slug pattern, which is a redirect to a *listing* — it passes
  // far less than one to the actual replacement page, and a visitor who searched
  // for Blue Raspberry got a grid to search again.
  { source: '/product-page/buy-7oh-canada-30mg-blue-raspberry-tablet', destination: '/product/blue-razz-30', permanent: true },   // 1700 impr, 37 clicks
  { source: '/product-page/buy-7oh-canada-15mg-tablet-berry-cherry-tablet', destination: '/product/berry-cherry-15', permanent: true }, // 926 impr
  { source: '/product-page/buy-100mg-mitragynine-lemon-kratom-extract-tablet-canada', destination: '/shop', permanent: true }, // 186 impr, 26 clicks · switched off by 2026-11-25, see RETIRED_PRODUCT_IDS
  { source: '/product-page/30mg-7oh-tablet-ice-berry', destination: '/shop', permanent: true },  // 82 impr · retired again 2026-10-11, see RETIRED_PRODUCT_IDS
  { source: '/product-page/80mg-7oh-tablet-spearmint', destination: '/product/spearmint-80', permanent: true },                   // 42 impr
  { source: '/product-page/15mg-7oh-tablet-mojito-mint-lime', destination: '/shop', permanent: true },                            // 39 impr · retired 2026-10-13, see RETIRED_PRODUCT_IDS
  { source: '/product-page/15mg-7oh-40mg-mitragynine-full-spectrum-tablet-mint', destination: '/shop', permanent: true }, // 35 impr · retired, see RETIRED_PRODUCT_IDS
  { source: '/product-page/50mg-7oh-tablet-wild-berry', destination: '/shop', permanent: true },                                  // indexed, no impressions yet · retired 2026-10-13
  // 🔴 Found by crawling the old site's sitemaps (2026-09-04), NOT by the Search
  // Console exports — it has earned no impressions, so it never appeared in the
  // Performance report the rest of this list was built from. It is nonetheless a
  // live, indexable page on the old store for a product we still sell, so
  // without this it fell to the `/product-page/:slug` pattern and landed on
  // `/shop`. That is the exact failure this map exists to prevent: a redirect to
  // a listing passes far less than one to the replacement page.
  // 🔑 The general lesson: GSC lists URLs that earned traffic; only a crawl (or
  // the sitemap) lists URLs that EXIST. A migration needs both, and the second
  // one has to be taken before the old site goes, because afterwards it cannot
  // be taken at all.
  { source: '/product-page/buy-7oh-canada-50mg-tablet-fruit-punch', destination: '/shop', permanent: true },                      // sitemap only, no impressions · retired 2026-10-13

  // ✅ The same correction as the assorted-fruit rule above. The reasoning here
  // was that "Ice Berry is the only mixed-berry 30mg tablet here" — true at the
  // time, and no longer: the catalogue export carries Mixed Berry as its own
  // product and it has been added. 🔑 Both of these were honest inferences that
  // happened to be wrong, and only the real catalogue could say so — a reminder
  // that "closest match by name" is a guess even when it reads as obvious.
  { source: '/product-page/buy-7oh-canada-30mg-tablet-mixed-berry', destination: '/shop', permanent: true },     // 78 impr · mixed-berry-30 retired

  // Discontinued products whose pages still rank. These cannot 404, and there is
  // no equivalent product to point at, so the shop is the honest answer — it's
  // the section index, which is the fallback the rules above call for. Listed
  // explicitly rather than left to the pattern because each one is a decision
  // that a retired product has no replacement, and because the numbers are worth
  // keeping next to it.
  //
  // ✅ Grape was the largest single loss in this whole map — 2402 impressions
  // and 73 clicks — and it pointed at /shop because no grape product existed.
  // **The product was added 2026-09-05** from the Wix catalogue export, so this
  // now lands on the page the URL actually earned its ranking for. A redirect to
  // a listing passes far less than one to the replacement page, which is why
  // this line was flagged as the first to change if Grape ever came back.
  { source: '/product-page/buy-7oh-canada-15mg-tablet-grape', destination: '/product/grape-15', permanent: true },                // 2402 impr, 73 clicks
  { source: '/product-page/buy-7oh-canada-93-pure-powder', destination: '/shop', permanent: true },                               // 946 impr, 25 clicks
  { source: '/product-page/buy-7oh-canada-83-pure-powder', destination: '/shop', permanent: true },                               // 727 impr, 20 clicks
  { source: '/product-page/buy-7oh-canada-77-pure-powder', destination: '/shop', permanent: true },                               // 546 impr
  { source: '/product-page/buy-95-pure-mitragynine-kratom-extract-powder-canada', destination: '/shop', permanent: true },        // 228 impr, 27 clicks
  { source: '/product-page/65-pure-7oh-powder', destination: '/shop', permanent: true },                                          // 175 impr
  // Added 2026-09-05 alongside Grape, same reason.
  // ⚠️ Repointed at `/shop` TWICE now and at the product once in between — on
  // sale 2026-09-12, off again by 2026-10-13. The second product to drift both
  // ways; see RETIRED_PRODUCT_IDS.
  { source: '/product-page/buy-7oh-canada-15mg-full-spectrum-tablet-strawberry-lemonade-canada', destination: '/shop', permanent: true }, // 57 impr · retired again 2026-10-13
  { source: '/product-page/buy-43-pure-mitragynine-full-spectrum-powder-canada', destination: '/shop', permanent: true },         // 27 impr
  // ⚠️ SR17018 is a DIFFERENT compound, not the 50mg Orange 7OH tablet. Sending
  // it to /product/orange-50 on the strength of the word "orange" would put a
  // visitor on the wrong chemical — which is why it went to /shop while no
  // SR17018 product existed.
  // ✅ **The real SR17018 tablet was added 2026-09-05**, so this can finally go
  // to the right page. Note the destination: `sr17018-orange-50`, NOT
  // `orange-50`. Those two ids differ by a prefix and are different compounds.
  { source: '/product-page/50mg-sr17018-tablet-orange', destination: '/product/sr17018-orange-50', permanent: true },

  // Content pages. `/category/buy-7oh-canada-products` is the old shop index and
  // ranks in its own right, so it gets an exact entry rather than falling to the
  // /category/:slug pattern — same destination today, but the exact rule keeps
  // working if that pattern is ever narrowed.
  { source: '/category/buy-7oh-canada-products', destination: '/shop', permanent: true },
  { source: '/about-7oh', destination: '/about', permanent: true },
  { source: '/shipping-returns-7ohyea', destination: '/shipping', permanent: true },

  // 🔴 These five had NO rule of any kind and would have 404'd on cutover —
  // 2231 impressions and 28 clicks between them. No Wix pattern covers them
  // because they are not products, categories or posts, just pages with
  // hand-made slugs, so nothing but an exact entry can catch them.
  //
  // /contact-7ohyea is the one that matters: 1176 impressions at position 2.26.
  { source: '/contact-7ohyea', destination: '/contact', permanent: true },        // 1176 impr, 16 clicks, pos 2.26
  { source: '/7oh-canada-blog', destination: '/blog', permanent: true },          // 940 impr, 12 clicks
  { source: '/affilate-program', destination: '/partner', permanent: true },      // 75 impr — Wix's own typo, kept verbatim
  { source: '/store-policy', destination: '/terms', permanent: true },            // 36 impr
  { source: '/blank', destination: '/', permanent: true },                        // 4 impr — a Wix stub with no equivalent

  // ── Blog posts ───────────────────────────────────────────────────────────
  //
  // All 39 imported posts kept Wix's own slugs, so `/post/:slug` → `/blog/:slug`
  // below covers them with no per-post list to drift. Checked against the
  // import migrations: 35 of the 38 ranking /post/ URLs resolve that way.
  //
  // 🔴 The other three are exactly the failure this file warns about — the
  // pattern would 301 them into a 404, which passes any checker that only reads
  // the first hop. They rank and were never imported, so they need naming.
  //
  // A typo variant of an article that DOES exist (/post/mgm-15-vs-7oh, 1410
  // impressions), so it goes to the real thing rather than the index.
  { source: '/post/mgm-15-vs-7-oh', destination: '/blog/mgm-15-vs-7oh', permanent: true },
  // A second spelling of the same article, found 404ing by the 2026-11-25
  // sprint audit: the `/post/:slug` pattern below sent it to
  // `/blog/mgm15-vs-7oh`, which does not exist.
  { source: '/post/mgm15-vs-7oh', destination: '/blog/mgm-15-vs-7oh', permanent: true },
  // Never imported. `mitragynine-vs-7-hydroxymitragynine` looked like the
  // closest match on title alone — but the old article's content cannot be read
  // from here, and pointing a ranking URL at an article that turns out to answer
  // a different question is the "wrong 301 is worse than none" case. The index
  // until someone can compare them.
  { source: '/post/navigating-pain-relief-the-key-differences-between-7-hydroxymitragynine-7oh-and-raw-kratom-powder', destination: '/blog', permanent: true }, // 376 impr
  // Never imported, and nothing here compares 7OH to opiates — that is a
  // clinical claim this site deliberately does not make. So the blog index is
  // the honest destination rather than a topically-adjacent article.
  { source: '/post/7-hydroxymitragynine-vs-traditional-opiates-a-deep-dive-into-pain-relief-effectiveness', destination: '/blog', permanent: true }, // 114 impr
];

/**
 * Hosts folded into the canonical one.
 *
 * `7ohyea.com` and `www.7ohyea.com` are a **second indexed copy of this store**.
 * Google has both domains' homepages and at least one `.com` content page, with
 * near-identical content to `.ca` — two sites competing for the same terms, each
 * diluting the other. The migration is the moment to consolidate, and `.ca` is
 * the side that keeps the rankings, the backlinks and the press coverage.
 *
 * Kept separate from ALL_REDIRECTS because these destinations are absolute URLs
 * rather than paths — a cross-host redirect has to name the host — and the
 * path-shape assertions in redirects.test.ts apply to the same-host map only.
 *
 * `:path*` on both sides is load-bearing: `7ohyea.com/product/lime-30` has to
 * reach the same product. Collapsing every alias URL onto `/` is the usual
 * shortcut and Google reads it as a soft 404, passing nothing.
 *
 * Deliberately excludes `*.vercel.app` — preview deploys must stay reachable to
 * be verifiable. robots.ts noindexes those instead, which is the right tool.
 *
 * 🔴 **`www.7ohyea.ca` is in this list, and it is the most load-bearing entry.**
 * Every single URL in the Search Console exports — all 132 rows across both
 * reports, including the homepage's 4,857 clicks — is on `www`, not the apex.
 * The old Wix site simply served the `www` host, so that is where every ranking
 * this migration exists to protect actually lives.
 *
 * Two ways that goes wrong at cutover, and this rule is the second line of
 * defence against both:
 *   - `www` not configured at all → every ranking URL fails to resolve. Nothing
 *     in code can fix that; the host has to exist in Vercel. Check it.
 *   - `www` added as an ordinary production domain rather than a redirect →
 *     the whole store is served on two hosts at once, which is precisely the
 *     second-indexed-copy problem the `.com` entries above exist to close.
 * Vercel normally handles this at the edge (add the domain, set it to redirect
 * to the apex), in which case this rule never fires. It is here so that the
 * canonical host does not depend on a dashboard setting nobody has verified —
 * `SITE_URL`, the sitemap and every canonical tag already commit to the apex,
 * and this makes the redirect agree with them by default rather than by luck.
 *
 * ⚠️ A legacy `www` URL therefore takes **two hops** (host, then path) where
 * the Vercel-level redirect is absent. That is fine — Google follows up to five
 * — but do not "optimise" it by pointing the apex at `www` instead: that would
 * contradict `SITE_URL` and make every canonical tag point at a host that
 * redirects away, and combined with this rule it is a redirect loop.
 */
export type HostRedirect = Redirect & { has: { type: 'host'; value: string }[] };

export const CANONICAL_HOST = new URL(SITE_URL).host;

export const HOST_REDIRECTS: HostRedirect[] = ['7ohyea.com', 'www.7ohyea.com', 'www.7ohyea.ca'].map(host => ({
  source: '/:path*',
  has: [{ type: 'host' as const, value: host }],
  destination: `${SITE_URL}/:path*`,
  permanent: true,
}));

/**
 * Wix's default URL shapes, mapped to the nearest section here.
 *
 * These are a safety net, not a substitute for the exact map. A visitor landing
 * on a product that no longer exists is better served by the shop than by a 404,
 * and a crawler follows the same logic — but a redirect to a *listing* passes
 * far less than one to the actual replacement page, so anything with real
 * traffic belongs in EXACT_REDIRECTS above.
 *
 * They are safe to ship before the mapping exists: none of these paths is used
 * by this site, so they cannot shadow a real route.
 */
export const PATTERN_REDIRECTS: Redirect[] = [
  // Wix Stores
  { source: '/product-page/:slug', destination: '/shop', permanent: true },
  { source: '/category/:slug', destination: '/shop', permanent: true },
  { source: '/store', destination: '/shop', permanent: true },
  { source: '/store/:path*', destination: '/shop', permanent: true },

  // Wix Blog. `:slug` on both sides — every post kept its Wix slug on import,
  // so the article that URL earned its ranking for is the article it lands on.
  //
  // The trade-off, stated plainly: a `/post/` URL for something never imported
  // now 404s where it used to reach the blog index. The sitemap listed exactly
  // 39 posts and all 39 were imported, so there is no such URL today — but if
  // posts are deleted in /admin, their old URLs go with them.
  { source: '/post/:slug', destination: '/blog/:slug', permanent: true },

  // Wix's own scaffolding, which it exposes publicly and Google sometimes indexes
  { source: '/_partials/:path*', destination: '/', permanent: true },
  { source: '/blank-:slug', destination: '/', permanent: true },
];

/**
 * Pages of ours that have been retired, pointed at whatever replaced them.
 *
 * Not a Wix migration — these are URLs this site itself served and no longer
 * does. They belong in the same map for the same reason: a path that was live,
 * linked from the nav and reachable from search must not start 404-ing because
 * the feature moved. Kept as its own list so the Wix map above stays exactly
 * what it claims to be — URLs observed in Google's index for the old site.
 *
 * Placed before the pattern fallbacks, since Next matches in order.
 */
export const RETIRED_ROUTES: Redirect[] = [
  // Saved products moved into the account, which is where the list actually
  // lives (it syncs per-account, not per-browser). The query string selects
  // that tab, so the redirect lands on the list rather than on Orders.
  { source: '/favorites', destination: '/account?tab=saved', permanent: true },

  // The COA guide articles were removed (owner, 2026-11-28 — see
  // blogRemoved.ts). Their URLs are indexed, so they land on the blog index
  // instead of a 404. The /post/ one is the old Wix URL, which the pattern rule
  // below would otherwise send to the removed article first.
  { source: '/blog/how-to-read-coa', destination: '/blog', permanent: true },
  { source: '/blog/read-coa', destination: '/blog', permanent: true },
  { source: '/post/how-to-read-coa', destination: '/blog', permanent: true },
  { source: '/blog/7oh-produit-canadien', destination: '/blog', permanent: true },
  { source: '/post/7oh-produit-canadien', destination: '/blog', permanent: true },
  { source: '/blog/7oh-qualite-laboratoire', destination: '/blog', permanent: true },
  { source: '/post/7oh-qualite-laboratoire', destination: '/blog', permanent: true },
  { source: '/blog/analyse-7-hydroxymitragynine', destination: '/blog', permanent: true },
  { source: '/post/analyse-7-hydroxymitragynine', destination: '/blog', permanent: true },
  { source: '/blog/approvisionnement-etalons-laboratoire', destination: '/blog', permanent: true },
  { source: '/post/approvisionnement-etalons-laboratoire', destination: '/blog', permanent: true },
  { source: '/blog/certificat-analyse-7oh', destination: '/blog', permanent: true },
  { source: '/post/certificat-analyse-7oh', destination: '/blog', permanent: true },
  { source: '/blog/choisir-format-dosage-recherche', destination: '/blog', permanent: true },
  { source: '/post/choisir-format-dosage-recherche', destination: '/blog', permanent: true },
  { source: '/blog/chromatographie-phase-inverse', destination: '/blog', permanent: true },
  { source: '/post/chromatographie-phase-inverse', destination: '/blog', permanent: true },
  { source: '/blog/commande-7oh-laboratoire', destination: '/blog', permanent: true },
  { source: '/post/commande-7oh-laboratoire', destination: '/blog', permanent: true },
  { source: '/blog/comprimes-de-mitragynine-recherche', destination: '/blog', permanent: true },
  { source: '/post/comprimes-de-mitragynine-recherche', destination: '/blog', permanent: true },
  { source: '/blog/concentration-massique-definition', destination: '/blog', permanent: true },
  { source: '/post/concentration-massique-definition', destination: '/blog', permanent: true },
  { source: '/blog/conditionnement-7oh-laboratoire', destination: '/blog', permanent: true },
  { source: '/post/conditionnement-7oh-laboratoire', destination: '/blog', permanent: true },
  { source: '/blog/conformite-achat-chimique-canada', destination: '/blog', permanent: true },
  { source: '/post/conformite-achat-chimique-canada', destination: '/blog', permanent: true },
  { source: '/blog/contamination-etalon-analytique', destination: '/blog', permanent: true },
  { source: '/post/contamination-etalon-analytique', destination: '/blog', permanent: true },
  { source: '/blog/conversion-concentration-molaire', destination: '/blog', permanent: true },
  { source: '/post/conversion-concentration-molaire', destination: '/blog', permanent: true },
  { source: '/blog/dosage-des-alcaloides', destination: '/blog', permanent: true },
  { source: '/post/dosage-des-alcaloides', destination: '/blog', permanent: true },
  { source: '/blog/erreur-de-pesee-poudre', destination: '/blog', permanent: true },
  { source: '/post/erreur-de-pesee-poudre', destination: '/blog', permanent: true },
  { source: '/blog/erreur-dilution-analytique', destination: '/blog', permanent: true },
  { source: '/post/erreur-dilution-analytique', destination: '/blog', permanent: true },
  { source: '/blog/etalon-interne-chromatographie', destination: '/blog', permanent: true },
  { source: '/post/etalon-interne-chromatographie', destination: '/blog', permanent: true },
  { source: '/blog/gestion-stock-etalons', destination: '/blog', permanent: true },
  { source: '/post/gestion-stock-etalons', destination: '/blog', permanent: true },
  { source: '/blog/humidite-poudre-laboratoire', destination: '/blog', permanent: true },
  { source: '/post/humidite-poudre-laboratoire', destination: '/blog', permanent: true },
  { source: '/blog/livraison-discrete-7oh-canada', destination: '/blog', permanent: true },
  { source: '/post/livraison-discrete-7oh-canada', destination: '/blog', permanent: true },
  { source: '/blog/livraison-rapide-7oh-canada', destination: '/blog', permanent: true },
  { source: '/post/livraison-rapide-7oh-canada', destination: '/blog', permanent: true },
  { source: '/blog/materiaux-reference-certifies', destination: '/blog', permanent: true },
  { source: '/post/materiaux-reference-certifies', destination: '/blog', permanent: true },
  { source: '/blog/matiere-premiere-mitragynine', destination: '/blog', permanent: true },
  { source: '/post/matiere-premiere-mitragynine', destination: '/blog', permanent: true },
  { source: '/blog/methode-des-ajouts-doses', destination: '/blog', permanent: true },
  { source: '/post/methode-des-ajouts-doses', destination: '/blog', permanent: true },
  { source: '/blog/pic-chromatographique-deforme', destination: '/blog', permanent: true },
  { source: '/post/pic-chromatographique-deforme', destination: '/blog', permanent: true },
  { source: '/blog/poudre-7oh-laboratoire', destination: '/blog', permanent: true },
  { source: '/post/poudre-7oh-laboratoire', destination: '/blog', permanent: true },
  { source: '/blog/poudre-mitragynine-analytique', destination: '/blog', permanent: true },
  { source: '/post/poudre-mitragynine-analytique', destination: '/blog', permanent: true },
  { source: '/blog/preuve-test-laboratoire-tiers', destination: '/blog', permanent: true },
  { source: '/post/preuve-test-laboratoire-tiers', destination: '/blog', permanent: true },
  { source: '/blog/quantite-standard-necessaire', destination: '/blog', permanent: true },
  { source: '/post/quantite-standard-necessaire', destination: '/blog', permanent: true },
  { source: '/blog/recuperation-echantillon-chimique', destination: '/blog', permanent: true },
  { source: '/post/recuperation-echantillon-chimique', destination: '/blog', permanent: true },
  { source: '/blog/reference-pour-etude-kratom', destination: '/blog', permanent: true },
  { source: '/post/reference-pour-etude-kratom', destination: '/blog', permanent: true },
  { source: '/blog/rendement-extraction-alcaloides', destination: '/blog', permanent: true },
  { source: '/post/rendement-extraction-alcaloides', destination: '/blog', permanent: true },
  { source: '/blog/repetabilite-reproductibilite-laboratoire', destination: '/blog', permanent: true },
  { source: '/post/repetabilite-reproductibilite-laboratoire', destination: '/blog', permanent: true },
  { source: '/blog/resoudre-defaut-homogeneite-lot', destination: '/blog', permanent: true },
  { source: '/post/resoudre-defaut-homogeneite-lot', destination: '/blog', permanent: true },
  { source: '/blog/resultats-test-lot-chimique', destination: '/blog', permanent: true },
  { source: '/post/resultats-test-lot-chimique', destination: '/blog', permanent: true },
  { source: '/blog/securite-etalon-alcaloide', destination: '/blog', permanent: true },
  { source: '/post/securite-etalon-alcaloide', destination: '/blog', permanent: true },
  { source: '/blog/signal-analytique-faible', destination: '/blog', permanent: true },
  { source: '/post/signal-analytique-faible', destination: '/blog', permanent: true },
  { source: '/blog/solvant-mitragynine', destination: '/blog', permanent: true },
  { source: '/post/solvant-mitragynine', destination: '/blog', permanent: true },
  { source: '/blog/standard-analytique-indisponible', destination: '/blog', permanent: true },
  { source: '/post/standard-analytique-indisponible', destination: '/blog', permanent: true },
  { source: '/blog/standardiser-protocole-laboratoire', destination: '/blog', permanent: true },
  { source: '/post/standardiser-protocole-laboratoire', destination: '/blog', permanent: true },
  { source: '/blog/validation-methode-analytique', destination: '/blog', permanent: true },
  { source: '/post/validation-methode-analytique', destination: '/blog', permanent: true },
  { source: '/blog/valider-dosage-7oh', destination: '/blog', permanent: true },
  { source: '/post/valider-dosage-7oh', destination: '/blog', permanent: true },
];

export const ALL_REDIRECTS: Redirect[] = [...EXACT_REDIRECTS, ...RETIRED_ROUTES, ...PATTERN_REDIRECTS];

/**
 * www.7ohyea.ca → the FINAL page, in one hop.
 *
 * 🔴 WHY. HOST_REDIRECTS alone moves `www.7ohyea.ca/post/mgm-15-vs-7oh` to
 * `7ohyea.ca/post/mgm-15-vs-7oh` (hop 1), where the path rule then sends it to
 * `/blog/mgm-15-vs-7oh` (hop 2). Measured 2026-12-18: every old Wix URL on `www`
 * takes two hops, and Search Console (Sep 14 – Dec 14) still lists them as
 * separate pages — ~200 clicks, ~6,000 impressions. This file's own rule is
 * "never chain", and the host rule created a chain nobody wrote.
 *
 * Each path rule is repeated here for the `www` host only, with an absolute
 * destination on the canonical host, so the old URL reaches its replacement
 * directly. It is derived from ALL_REDIRECTS rather than copied, so the two
 * cannot drift.
 *
 * ⚠️ ORDER MATTERS. next.config.ts puts these BEFORE HOST_REDIRECTS (first match
 * wins). A `www` path that has no rule here still falls through to the generic
 * host rule, which keeps the path — so nothing that redirected before stops.
 *
 * ⚠️ If Vercel has a domain-level www → apex redirect set in the dashboard, it
 * runs before the app and these never fire. Check the first hop's `Location`
 * after deploy (see seo/log.md).
 */
export const WWW_DIRECT_REDIRECTS: HostRedirect[] = ALL_REDIRECTS.map(r => ({
  source: r.source,
  has: [{ type: 'host' as const, value: `www.${CANONICAL_HOST}` }],
  destination: `${SITE_URL}${r.destination}`,
  permanent: r.permanent,
}));
