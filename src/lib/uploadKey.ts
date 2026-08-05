import { createHash } from 'node:crypto';
import { slugify } from './upload';

// SERVER ONLY. Split out of upload.ts because that module is imported by the
// admin page, which is a client component — pulling node:crypto into the browser
// bundle either fails the build or ships a pointless polyfill.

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
