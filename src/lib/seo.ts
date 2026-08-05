// Canonical URLs and absolute asset URLs for metadata and structured data.
//
// Search engines and social scrapers need ABSOLUTE URLs — a relative path in an
// og:image or a JSON-LD `image` is silently dropped, so the product shows up in
// results with no picture.
//
// Browser-safe (no node: imports): imported by both server metadata and client
// components that emit JSON-LD.

export const SITE_URL = 'https://7ohyea.com';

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
 * `https://7ohyea.com https://xyz.supabase.co/...` and breaks it.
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
