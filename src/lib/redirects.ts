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

export type Redirect = { source: string; destination: string; permanent: boolean };

/**
 * Exact old → new pairs. **This is the part that still needs the real data.**
 *
 * Empty on purpose rather than filled with guesses: a redirect pointing at the
 * wrong page is worse than none, because it silently sends both the visitor and
 * the crawler somewhere irrelevant and looks like it works.
 */
export const EXACT_REDIRECTS: Redirect[] = [
  // Example of the shape once the Search Console export is in hand:
  // { source: '/product-page/berry-cherry-15mg', destination: '/product/berry-cherry-15', permanent: true },
];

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

export const ALL_REDIRECTS: Redirect[] = [...EXACT_REDIRECTS, ...PATTERN_REDIRECTS];
