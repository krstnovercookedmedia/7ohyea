// Canonical URLs and absolute asset URLs for metadata and structured data.
//
// Search engines and social scrapers need ABSOLUTE URLs — a relative path in an
// og:image or a JSON-LD `image` is silently dropped, so the product shows up in
// results with no picture.
//
// Browser-safe (no node: imports): imported by both server metadata and client
// components that emit JSON-LD.

export const SITE_URL = 'https://7ohyea.ca';

/**
 * Is this request host the one we publish canonical URLs for?
 *
 * Used by robots.ts to allow indexing on exactly one host. The invariant worth
 * holding onto: only let a host be indexed if the canonical tags it serves point
 * at *itself*. Any other host — a *.vercel.app deploy, a staging copy on another
 * account — serves pages whose canonical names a different domain, which is the
 * textbook duplicate-content setup and splits ranking between the two.
 *
 * `www` is normalised off both sides deliberately. The old site was reachable at
 * `www.7ohyea.ca`, so a bare hostname comparison against SITE_URL would treat
 * the real production site as foreign and noindex it — the one failure here that
 * would be genuinely expensive, and silent until traffic disappeared.
 */
function normaliseHost(host: string): string {
  return host.toLowerCase().trim().replace(/:\d+$/, '').replace(/^www\./, '');
}

export function isCanonicalHost(host: string | null | undefined): boolean {
  const h = normaliseHost(host || '');
  if (!h) return false; // unknown host: assume not production, so don't invite crawlers
  return h === normaliseHost(new URL(SITE_URL).host);
}

/** Absolute URL for a site-relative path. Passes an absolute URL through. */
export function absoluteUrl(path: string): string {
  const p = (path || '').trim();
  if (/^https?:\/\//i.test(p)) return p;
  return `${SITE_URL}/${p.replace(/^\/+/, '')}`;
}

/**
 * Absolute URL for a product image, or undefined if there isn't a usable one.
 *
 * `products.img` holds either a local path (`/products/x.webp`, the original
 * catalogue) or an absolute Supabase Storage URL (anything uploaded through
 * /admin). Blindly prefixing the site origin — which is what the product page
 * used to do — turns an uploaded image into
 * `https://7ohyea.ca https://xyz.supabase.co/...` and breaks it.
 */
export function absoluteImageUrl(img: string | null | undefined): string | undefined {
  const v = (img || '').trim();
  if (!v) return undefined;
  if (/^https:\/\//i.test(v)) return v;
  // Reject anything that isn't a plain site-relative path: protocol-relative
  // (`//host`), data: and javascript: must never reach a meta tag.
  if (!v.startsWith('/') || v.startsWith('//')) return undefined;
  return absoluteUrl(v);
}
