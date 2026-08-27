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

  // ---------------------------------------------------------------------
  // Blog posts, from `https://www.7ohyea.ca/blog-posts-sitemap.xml`
  // (39 posts, captured 2026-08-27).
  //
  // Different provenance from the block above, and weaker: the sitemap is
  // what Wix *publishes*, not what Google *indexed*, so it proves a URL
  // exists rather than that it earns impressions. The Search Console export
  // is still the thing that would rank these. What the sitemap does give is
  // completeness — the RSS feed caps at the 20 most recent items and had
  // none of the March or July posts in it at all.
  //
  // Only posts whose slug names its subject unambiguously are listed. The
  // article bodies could not be read from here, so anything needing a guess
  // about *content* is deliberately left to the `/post/:slug` → `/blog`
  // fallback: a redirect to the wrong page is worse than one to the index,
  // because it looks handled.
  //
  // **No `/blog/<slug>` destinations here, deliberately.** An individual
  // article exists only while a row exists: the owner can delete any post in
  // /admin, and since the site now honours that (see blogFallback.ts) the post
  // 404s the moment they do. A redirect is a permanent, cached promise, so it
  // must point at something the *build* guarantees. `/learn` is a static page
  // covering what 7OH is, how to handle and store it, and how to read a batch
  // report — which is the subject of all five of these — and it cannot be
  // deleted from the admin panel.

  // Same subject, covered by Handling & Purity.
  { source: '/post/what-is7-hydroxymitragynine-7oh-a-complete-research-guide-for-canada', destination: '/learn', permanent: true },
  { source: '/post/7oh-vs-7-hydroxymitragynine', destination: '/learn', permanent: true },
  { source: '/post/mitragynine-vs-7-hydroxymitragynine', destination: '/learn', permanent: true },
  { source: '/post/how-to-read-coa', destination: '/learn', permanent: true },
  { source: '/post/custom-7oh-dosage', destination: '/learn', permanent: true },

  // "Can you order 7OH online in Canada right now — a 2026 legal and safety
  // guide" is the legality page's subject, not the shop's.
  { source: '/post/can-you-order-7oh-online-in-canada-right-now-a-2026-legal-and-safety-guide', destination: '/legality', permanent: true },

  // Buying intent. The shop is the closest equivalent — these ask which
  // product to get, what it costs, or where to get it, and no single article
  // answers that.
  { source: '/post/buy-7oh-in-canada-a-complete-guide-to-research-grade7-hydroxymitragynine', destination: '/shop', permanent: true },
  { source: '/post/best-7oh-tablets', destination: '/shop', permanent: true },
  { source: '/post/7oh-powder-vs-tablets', destination: '/shop', permanent: true },
  { source: '/post/7-hydroxymitragynine-cost', destination: '/shop', permanent: true },
  { source: '/post/canadian-research-chemical-suppliers', destination: '/shop', permanent: true },
  { source: '/post/sigma-aldrich-alternatives', destination: '/shop', permanent: true },
  { source: '/post/mgm-15-vs-7oh', destination: '/shop', permanent: true },

  // Bulk purchasing is the wholesale page's whole subject.
  { source: '/post/bulk-7-hydroxymitragynine-purchasing', destination: '/wholesale', permanent: true },

  // cherry-30 is the only MGM-15 product in the catalogue (batch MGM-2505-CH),
  // so a search for the compound has a real destination rather than a listing.
  { source: '/post/mgm-15', destination: '/product/cherry-30', permanent: true },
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

  // Wix Blog
  { source: '/post/:slug', destination: '/blog', permanent: true },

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
