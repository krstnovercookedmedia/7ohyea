import { describe, it, expect } from 'vitest';
import { blogImage, BLOG_IMAGES, DEFAULT_BLOG_IMAGE } from './blogImages';

// Three fallback tiers, and the interesting cases are all at the boundaries
// between them — an admin-chosen image has to beat the built-in map, and the
// map has to survive a post that simply has no image chosen yet.

describe('blogImage', () => {
  it('prefers what the admin chose over the built-in map', () => {
    const url = 'https://xyz.supabase.co/storage/v1/object/public/product-images/x-abc.webp';
    expect(blogImage('what-is-7oh', url)).toBe(url);
  });

  it('falls back to the built-in map when no image is chosen', () => {
    expect(blogImage('what-is-7oh')).toBe(BLOG_IMAGES['what-is-7oh']);
    expect(blogImage('what-is-7oh', undefined)).toBe(BLOG_IMAGES['what-is-7oh']);
  });

  it('treats null from the database as unset', () => {
    // Supabase returns null, not undefined, for an empty column.
    expect(blogImage('storage', null)).toBe(BLOG_IMAGES['storage']);
  });

  it('treats the empty string as unset', () => {
    // ImageField's Remove button writes '', not undefined. With `??` alone this
    // would return '' and render a broken image.
    expect(blogImage('storage', '')).toBe(BLOG_IMAGES['storage']);
    expect(blogImage('storage', '   ')).toBe(BLOG_IMAGES['storage']);
  });

  it('falls back to a real photo for a post the map has never heard of', () => {
    // A post written in /admin. Before blog_posts.img existed this was the only
    // outcome available to it, which is the gap this column closes.
    expect(blogImage('a-brand-new-article')).toBe(DEFAULT_BLOG_IMAGE);
  });

  it('never returns an empty string', () => {
    for (const id of [...Object.keys(BLOG_IMAGES), 'unknown']) {
      for (const img of [undefined, null, '', '  ']) {
        expect(blogImage(id, img)).not.toBe('');
      }
    }
  });

  it('trims a pasted path, since the field accepts typing', () => {
    expect(blogImage('storage', '  /photos/car-red-pouch.webp ')).toBe('/photos/car-red-pouch.webp');
  });

  it('points every built-in entry at a file the repo actually ships', async () => {
    // The map is hand-maintained, and a typo here is a broken image on a live
    // page that nothing else would catch.
    const { access } = await import('node:fs/promises');
    const path = await import('node:path');
    for (const [id, src] of Object.entries(BLOG_IMAGES)) {
      await expect(
        access(path.join(process.cwd(), 'public', src)),
        `${id} -> ${src}`,
      ).resolves.toBeUndefined();
    }
    await expect(access(path.join(process.cwd(), 'public', DEFAULT_BLOG_IMAGE))).resolves.toBeUndefined();
  });
});
