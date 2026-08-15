import { describe, it, expect } from 'vitest';
import {
  isOwnReviewImage, sanitizeReviewImages, reviewImageUrl,
  MAX_REVIEW_IMAGES, REVIEW_BUCKET,
} from './reviewUpload';

// The review upload endpoint is public, and the review POST takes an `images`
// array from the client. Between those two facts, everything here is
// attacker-controlled input. These tests cover the one function standing between
// a crafted request and a third-party image rendering on a product page under
// our brand — where its owner could swap the picture after moderation approved
// something harmless.

const SB = 'https://gqyvpfdxczvzevughqkx.supabase.co';
const ok = (key: string) => reviewImageUrl(SB, key);

describe('isOwnReviewImage', () => {
  it('accepts a URL this server issued', () => {
    expect(isOwnReviewImage(ok('review-a1b2c3d4e5.webp'), SB)).toBe(true);
  });

  it('rejects any other host', () => {
    for (const url of [
      'https://evil.example/review-a1b2c3d4e5.webp',
      'https://gqyvpfdxczvzevughqkx.supabase.co.evil.example/storage/v1/object/public/review-images/x.webp',
      'http://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/x.webp', // http
    ]) {
      expect(isOwnReviewImage(url, SB), url).toBe(false);
    }
  });

  it('anchors on the host, not merely on the bucket name appearing somewhere', () => {
    // Built so the malicious host is EXACTLY as long as ours: slicing the prefix
    // length off it then yields a perfectly valid-looking key, so the filename
    // check alone would wave it through. Only comparing from the start of the
    // string catches this. Written after a mutation — swapping startsWith() for
    // includes() — passed every other test in this file.
    const evilHost = SB.replace('gqyvpfdxczvzevughqkx', 'evilaaaaaaaaaaaaaaaa');
    expect(evilHost).toHaveLength(SB.length);
    const url = `${evilHost}/storage/v1/object/public/${REVIEW_BUCKET}/review-1111111111.webp`;
    expect(isOwnReviewImage(url, SB)).toBe(false);
    expect(sanitizeReviewImages([url], SB)).toEqual([]);
  });

  it('rejects our other buckets', () => {
    // product-images is writable only by admins; a review must not be able to
    // point at it, and more importantly the prefix check must be exact rather
    // than a substring match on the project URL.
    expect(isOwnReviewImage(`${SB}/storage/v1/object/public/product-images/x.webp`, SB)).toBe(false);
  });

  it('rejects traversal and nested keys', () => {
    for (const key of ['../product-images/x.webp', 'a/b.webp', '..%2Fx.webp', '.webp', '-x.webp']) {
      expect(isOwnReviewImage(ok(key), SB), key).toBe(false);
    }
  });

  it('rejects anything that is not a .webp', () => {
    // The bucket only accepts image/webp, but the URL check is what stops a
    // review referencing an .html or .svg that someone could then link a victim
    // to from our own domain.
    for (const key of ['x.html', 'x.svg', 'x.webp.html', 'x.jpg']) {
      expect(isOwnReviewImage(ok(key), SB), key).toBe(false);
    }
  });

  it('rejects everything when the server URL is unset', () => {
    // An unset env must not turn into a prefix of "" that matches every string.
    expect(isOwnReviewImage(ok('review-a1b2c3d4e5.webp'), '')).toBe(false);
    expect(isOwnReviewImage('anything', '')).toBe(false);
  });

  it('handles junk without throwing', () => {
    for (const v of ['', '   ', 'not a url', 'javascript:alert(1)', 'data:image/webp;base64,AA']) {
      expect(isOwnReviewImage(v, SB), v).toBe(false);
    }
  });
});

describe('sanitizeReviewImages', () => {
  it('keeps our URLs and drops the rest', () => {
    const mine = ok('review-1111111111.webp');
    expect(sanitizeReviewImages([mine, 'https://evil.example/x.webp'], SB)).toEqual([mine]);
  });

  it('drops rather than rejecting the whole review', () => {
    // A review is worth keeping even when an attachment doesn't validate —
    // failing the submission would lose the customer's written words too.
    expect(sanitizeReviewImages(['https://evil.example/x.webp'], SB)).toEqual([]);
  });

  it('caps the count no matter what is sent', () => {
    const many = Array.from({ length: 20 }, (_, i) => ok(`review-${String(i).padStart(10, '0')}.webp`));
    expect(sanitizeReviewImages(many, SB)).toHaveLength(MAX_REVIEW_IMAGES);
  });

  it('de-duplicates', () => {
    const one = ok('review-1111111111.webp');
    expect(sanitizeReviewImages([one, one, one], SB)).toEqual([one]);
  });

  it('returns an empty array for anything that is not a list', () => {
    // The column is NOT NULL, and the product page maps over it without a guard.
    for (const v of [undefined, null, 'string', 42, {}, [1, 2, 3], [null]]) {
      expect(sanitizeReviewImages(v, SB), JSON.stringify(v)).toEqual([]);
    }
  });
});

describe('reviewImageUrl', () => {
  it('builds a URL in the review bucket, tolerating a trailing slash', () => {
    expect(reviewImageUrl(SB, 'x.webp')).toContain(`/${REVIEW_BUCKET}/x.webp`);
    expect(reviewImageUrl(`${SB}/`, 'x.webp')).toBe(reviewImageUrl(SB, 'x.webp'));
  });
});
