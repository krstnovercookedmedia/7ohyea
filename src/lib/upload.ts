// Product image uploads.
//
// Shared by the API route AND the admin page (a client component), so this module
// must stay free of node: imports. The one piece that needs crypto — storageKey —
// lives in ./uploadKey instead.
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

/**
 * Will **`next/image`** render this source?
 *
 * 🔴 **A STRICTER question than `isUsableImageRef` above, and the difference is
 * the bug.** That one asks "is this a sane reference" and passes *any* https
 * URL. The optimizer additionally requires the host to be in
 * `images.remotePatterns`, and refuses anything else **before it fetches**:
 * `/_next/image?url=…` answers **400 `"url" parameter is not allowed`**. So the
 * `<img>` renders pointing at a 400 and the reader sees a broken-image icon.
 * Measured against a real `next start`, not inferred.
 *
 * 🔑 That is how the blog broke (Andrew, 2026-09-28: *"none of the article
 * cover photos are showing up"*). `/api/blog/ingest` wrote the publishing
 * tool's own `heroImageUrl` straight into `blog_posts.img`; nothing rehosted it
 * and nothing checked the host, so every agency-written post rendered a broken
 * icon while the Wix-imported posts beside them were fine — those had been
 * rehosted onto our own bucket back in August.
 *
 * ⚠️ **`products.img` has the same exposure** and is why this lives here rather
 * than in `blogImages.ts`: the admin image field accepts a *pasted* value, so a
 * product can carry a foreign URL just as easily, and `ProductCard` renders it
 * through `next/image` too. One predicate, both call sites.
 *
 * ⚠️ **The allow-list is a second copy of `next.config.ts`'s `remotePatterns`,
 * tied to it by a test.** It cannot be imported — this module is read by the
 * admin panel, a client component, and the config pulls in the whole redirect
 * map. Two hand-written copies is the `trackingUrl()` failure, so
 * `upload.test.ts` parses the config and fails if they disagree.
 */
export function canRenderImage(value: string): boolean {
  const v = (value || '').trim();
  if (!v) return false;
  // Served by this app, so it never reaches the optimizer's allow-list.
  if (v.startsWith('/')) return !v.startsWith('//');
  let u: URL;
  try { u = new URL(v); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  return u.hostname.endsWith('.supabase.co')
    && u.pathname.startsWith('/storage/v1/object/public/');
}
