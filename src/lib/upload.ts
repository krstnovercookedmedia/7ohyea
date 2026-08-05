import { createHash } from 'node:crypto';

// Product image uploads.
//
// Before this, `products.img` had to be a path to a file already sitting in
// public/products/, which meant the owner could not add a product image at all
// without a developer committing a file and redeploying. Uploads go to Supabase
// Storage instead — the project already exists, so no new service or credential.
//
// The validation here is deliberately paranoid even though the endpoint is
// admin-only: `file.type` is supplied by the browser and trivially forged, so it
// is treated as a hint. The real check is that sharp can decode the bytes as an
// image, which happens in the route.

export const BUCKET = 'product-images';

/** 5 MB. A phone photo is 2–4 MB; anything larger is a mistake, not a product shot. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Longest edge kept. Product tiles render at ~400px, so 1200 covers 3x displays. */
export const MAX_IMAGE_EDGE = 1200;

export const ALLOWED_UPLOAD_TYPES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/avif',
] as const;

export type UploadCheck = { ok: true } | { ok: false; error: string };

/**
 * Cheap pre-flight checks, before spending time decoding.
 *
 * The messages here are user-facing and specific, unlike the public API's
 * deliberately vague 400s — this endpoint is behind admin auth, and the person
 * seeing it needs to know whether to shrink the file or convert it.
 */
export function validateUpload(file: { type?: string; size?: number } | null): UploadCheck {
  if (!file) return { ok: false, error: 'No file was received.' };

  const size = Number(file.size) || 0;
  if (size === 0) return { ok: false, error: 'That file is empty.' };
  if (size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `That image is ${(size / 1024 / 1024).toFixed(1)} MB. The limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` };
  }

  const type = (file.type || '').toLowerCase();
  if (!type.startsWith('image/')) return { ok: false, error: 'That file is not an image.' };
  if (!ALLOWED_UPLOAD_TYPES.includes(type as typeof ALLOWED_UPLOAD_TYPES[number])) {
    return { ok: false, error: 'Use a JPEG, PNG, WebP or AVIF image.' };
  }
  return { ok: true };
}

/** Filesystem-safe slug for the product half of a storage key. */
export function slugify(input: string): string {
  const s = (input || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')  // strip accents
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || 'product';
}

/**
 * Storage key for a processed image.
 *
 * Includes a short hash of the FINAL bytes, which does three things: identical
 * re-uploads collapse onto one object, a changed image gets a new URL so no CDN
 * or browser serves the stale one, and two products with similar names can't
 * collide.
 */
export function storageKey(productId: string | undefined, bytes: Uint8Array | Buffer): string {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
  return `${slugify(productId || 'product')}-${hash}.webp`;
}

/** Public URL for an object in the products bucket. */
export function publicUrl(supabaseUrl: string, key: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/${key}`;
}

/**
 * Is this value something we can render?
 *
 * Local paths (`/products/x.webp`) must keep working — the existing catalogue
 * uses them and those files still ship in public/. Anything else has to be an
 * https URL; a bare filename or a javascript: URI is rejected.
 */
export function isUsableImageRef(value: string): boolean {
  const v = (value || '').trim();
  if (!v) return false;
  if (v.startsWith('/')) return !v.startsWith('//');   // '//host' is protocol-relative, not local
  try {
    return new URL(v).protocol === 'https:';
  } catch {
    return false;
  }
}
