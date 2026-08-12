import { describe, it, expect } from 'vitest';
import {
  validateUpload, slugify, publicUrl, isUsableImageRef,
  MAX_UPLOAD_BYTES, BUCKET,
} from './upload';
import { storageKey } from './uploadKey';

// upload.ts is imported by the admin page (a client component), so it must not
// pull in node: modules. This asserts that stays true — a stray `node:crypto`
// import there would either fail the build or ship a polyfill to every visitor.
import { readFileSync } from 'node:fs';
describe('modules the admin client component imports stay browser-safe', () => {
  // blogImages.ts joined this list when the admin blog list started rendering a
  // thumbnail through blogImage(). It's pure data today, which is exactly when
  // a `node:path` "just to join a path" is most tempting to add.
  for (const file of ['./upload.ts', './blogImages.ts', './crop.ts']) {
    it(`${file} imports no node: modules`, () => {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(src).not.toMatch(/from\s+'node:/);
      expect(src).not.toMatch(/require\(\s*'node:/);
    });
  }
});

describe('validateUpload', () => {
  it('accepts the formats a phone or a designer will actually produce', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp', 'image/avif']) {
      expect(validateUpload({ type, size: 1000 }), type).toEqual({ ok: true });
    }
  });

  it('is case-insensitive about the mime type', () => {
    expect(validateUpload({ type: 'IMAGE/JPEG', size: 1000 }).ok).toBe(true);
  });

  it('rejects a missing, empty or oversized file', () => {
    expect(validateUpload(null).ok).toBe(false);
    expect(validateUpload({ type: 'image/png', size: 0 }).ok).toBe(false);
    expect(validateUpload({ type: 'image/png', size: MAX_UPLOAD_BYTES + 1 }).ok).toBe(false);
    expect(validateUpload({ type: 'image/png', size: MAX_UPLOAD_BYTES }).ok).toBe(true);
  });

  it('says how big the file was, so the message is actionable', () => {
    const r = validateUpload({ type: 'image/png', size: 9 * 1024 * 1024 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/9\.0 MB/);
  });

  it('rejects non-images and image types we do not process', () => {
    for (const type of ['application/pdf', 'text/html', 'image/svg+xml', 'image/gif', '']) {
      expect(validateUpload({ type, size: 1000 }).ok, type).toBe(false);
    }
  });

  it('rejects SVG specifically', () => {
    // SVG is XML and can carry script; it is also not something sharp should be
    // rasterising from an untrusted upload.
    expect(validateUpload({ type: 'image/svg+xml', size: 100 }).ok).toBe(false);
  });
});

describe('slugify', () => {
  it('makes a safe key fragment', () => {
    expect(slugify('Blue Razz 30')).toBe('blue-razz-30');
    expect(slugify('15 mg 7OH / 40 mg "Full Spectrum"')).toBe('15-mg-7oh-40-mg-full-spectrum');
  });

  it('strips accents rather than dropping the word', () => {
    expect(slugify('Crème Brûlée')).toBe('creme-brulee');
  });

  it('never returns an empty or path-traversing value', () => {
    for (const input of ['', '   ', '///', '../../etc/passwd', '...', '!!!']) {
      const s = slugify(input);
      expect(s.length, input).toBeGreaterThan(0);
      expect(s, input).not.toContain('/');
      expect(s, input).not.toContain('..');
    }
  });

  it('caps the length', () => {
    expect(slugify('x'.repeat(300)).length).toBeLessThanOrEqual(48);
  });
});

describe('storageKey', () => {
  const bytes = Buffer.from('fake-image-bytes');

  it('always ends in .webp, since everything is converted', () => {
    expect(storageKey('blue-razz-30', bytes)).toMatch(/^blue-razz-30-[0-9a-f]{10}\.webp$/);
  });

  it('is stable for identical bytes and different for changed bytes', () => {
    expect(storageKey('p', bytes)).toBe(storageKey('p', bytes));
    expect(storageKey('p', Buffer.from('other'))).not.toBe(storageKey('p', bytes));
  });

  it('separates two products with the same image', () => {
    expect(storageKey('a', bytes)).not.toBe(storageKey('b', bytes));
  });

  it('handles a missing product id', () => {
    expect(storageKey(undefined, bytes)).toMatch(/^product-[0-9a-f]{10}\.webp$/);
  });

  it('cannot be steered out of the bucket', () => {
    const key = storageKey('../../evil', bytes);
    expect(key).not.toContain('..');
    expect(key).not.toContain('/');
  });
});

describe('publicUrl', () => {
  it('builds the storage URL and tolerates a trailing slash', () => {
    const want = `https://x.supabase.co/storage/v1/object/public/${BUCKET}/k.webp`;
    expect(publicUrl('https://x.supabase.co', 'k.webp')).toBe(want);
    expect(publicUrl('https://x.supabase.co/', 'k.webp')).toBe(want);
  });
});

describe('isUsableImageRef', () => {
  it('keeps the existing local paths working', () => {
    // The catalogue still references files in public/products/.
    expect(isUsableImageRef('/products/blue-razz-30.webp')).toBe(true);
  });

  it('accepts an https URL', () => {
    expect(isUsableImageRef('https://x.supabase.co/storage/v1/object/public/product-images/a.webp')).toBe(true);
  });

  it('rejects anything that would not render or would be unsafe', () => {
    for (const bad of ['', '   ', 'blue.webp', 'http://x/a.png', 'javascript:alert(1)',
                       'data:image/png;base64,AAA', '//evil.example/a.png']) {
      expect(isUsableImageRef(bad), bad).toBe(false);
    }
  });
});
