// Customer photo uploads on reviews.
//
// Separate from upload.ts because the threat model is different, not because the
// mechanics are. Product uploads sit behind admin auth; this endpoint is open to
// anyone on the internet, which changes three things:
//
//   • a different bucket, so a hostile upload can never be mistaken for — or
//     collide with — a product photo,
//   • a hard cap on how many images one review may carry,
//   • the URLs a review may reference are validated on the way IN, not trusted.
//
// That last one matters most. The review POST accepts an `images` array, and
// without a check a crafted request could attach any URL on the internet and we
// would render it on the product page: someone else's bandwidth, someone else's
// content, under our brand, with the image swappable after moderation approved
// something harmless.
//
// Browser-safe (no node: imports) — the review form imports this to validate
// before uploading, the same arrangement upload.ts has with uploadKey.ts.

export const REVIEW_BUCKET = 'review-images';

/**
 * Most people attach one photo. Three is generous; the cap exists so a single
 * submission can't be used to bulk-load storage.
 */
export const MAX_REVIEW_IMAGES = 3;

/** Longest edge kept. Review photos render at ~150px thumbs, 1000px opens fine. */
export const MAX_REVIEW_IMAGE_EDGE = 1000;

/** Public URL for an object in the review bucket. */
export function reviewImageUrl(supabaseUrl: string, key: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${REVIEW_BUCKET}/${key}`;
}

/**
 * Is this URL one we produced?
 *
 * Anchored to the exact public prefix of our own bucket, so
 * `https://evil.example/x.webp` and `https://our-project.supabase.co/…/product-images/…`
 * are both rejected. Called on the review POST — the client sends URLs back to
 * us and they are attacker-controlled until this says otherwise.
 *
 * `supabaseUrl` comes from the server's own env, never from the request.
 */
export function isOwnReviewImage(url: string, supabaseUrl: string): boolean {
  const v = (url || '').trim();
  if (!v || !supabaseUrl) return false;
  const prefix = reviewImageUrl(supabaseUrl, '');
  if (!v.startsWith(prefix)) return false;
  // Reject traversal and nested paths: the key is one flat filename.
  const key = v.slice(prefix.length);
  return /^[a-z0-9][a-z0-9-]*\.webp$/.test(key);
}

/**
 * Filter an incoming list down to images we actually issued.
 *
 * Drops rather than rejects: a review is worth keeping even if one attachment
 * doesn't validate, and failing the whole submission would lose the customer's
 * written words over a bad URL.
 */
export function sanitizeReviewImages(input: unknown, supabaseUrl: string): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const v = item.trim();
    if (!isOwnReviewImage(v, supabaseUrl) || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
    if (out.length >= MAX_REVIEW_IMAGES) break;
  }
  return out;
}
