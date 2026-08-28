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
  { source: '/product-page/buy-7oh-canada-50mg-tablet-orange', destination: '/product/orange-50', permanent: true },
  { source: '/product-page/buy-7oh-canada-30mg-strawberry-lime-tablet', destination: '/product/strawberry-lime-30', permanent: true },
  { source: '/product-page/buy-7oh-tablets-canada-30mg-lime', destination: '/product/lime-30', permanent: true },
  // Wix's original slug for the same Lime tablet, from before the page was
  // renamed. Still indexed, so both have to be honoured.
  { source: '/product-page/buy-7oh-tablets-canada', destination: '/product/lime-30', permanent: true },
  { source: '/product-page/buy-30mg-mgm15-tablet-cherry', destination: '/product/cherry-30', permanent: true },
  // "Mixed Berry" on the old site. Mapped by inference from the name — worth
  // confirming against the live Wix product before cutover.
  { source: '/product-page/7oh-30mg-single-tablet-assorted-fruit-flavors', destination: '/product/ice-berry-30', permanent: true },

  // Discontinued products whose pages still rank. These cannot 404, and there
  // is no equivalent product to point at, so the shop is the honest answer —
  // it's the section index, which is the fallback the rules above call for.
  { source: '/product-page/buy-7oh-canada-93-pure-powder', destination: '/shop', permanent: true },
  { source: '/product-page/buy-7oh-canada-83-pure-powder', destination: '/shop', permanent: true },

  // Content pages. `/category/buy-7oh-canada-products` is the old shop index and
  // ranks in its own right, so it gets an exact entry rather than falling to the
  // /category/:slug pattern — same destination today, but the exact rule keeps
  // working if that pattern is ever narrowed.
  { source: '/category/buy-7oh-canada-products', destination: '/shop', permanent: true },
  { source: '/about-7oh', destination: '/about', permanent: true },
  { source: '/shipping-returns-7ohyea', destination: '/shipping', permanent: true },

  // No `/post/...` entries here on purpose. All 39 posts from the old blog were
  // imported keeping Wix's own slugs, so every old URL maps to the new one by
  // swapping `/post/` for `/blog/` — one pattern rule below covers the lot, and
  // there is no per-post list that can drift out of sync with the database.
  //
  // Fifteen exact rules used to sit here, pointing the more commercial slugs at
  // /shop, /learn, /wholesale and /legality. They were right while the articles
  // did not exist here; now that each one has its own page, sending a visitor to
  // a section index instead would pass far less of what the URL ranks for.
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
 */
export type HostRedirect = Redirect & { has: { type: 'host'; value: string }[] };

export const CANONICAL_HOST = new URL(SITE_URL).host;

export const HOST_REDIRECTS: HostRedirect[] = ['7ohyea.com', 'www.7ohyea.com'].map(host => ({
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
];

export const ALL_REDIRECTS: Redirect[] = [...EXACT_REDIRECTS, ...RETIRED_ROUTES, ...PATTERN_REDIRECTS];
