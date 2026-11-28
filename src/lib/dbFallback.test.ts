import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { rowsOrFallback } from './dbFallback';

const SHIPPED = [{ id: 'what-is-7oh' }, { id: 'start-low' }];

describe('rowsOrFallback', () => {
  it('returns an empty list when the database says there are no posts', () => {
    // The bug this exists for: the owner deleted every post in /admin and the
    // site went on serving the six that ship in the codebase.
    expect(rowsOrFallback([], null, SHIPPED)).toEqual([]);
  });

  it('returns the rows when there are some', () => {
    const rows = [{ id: 'imported' }];
    expect(rowsOrFallback(rows, null, SHIPPED)).toBe(rows);
  });

  it('falls back when the query errored', () => {
    // An outage is not an answer. A blank blog during a Supabase incident is
    // worse than serving the copies that ship in the build.
    expect(rowsOrFallback([], { message: 'connection refused' }, SHIPPED)).toBe(SHIPPED);
    expect(rowsOrFallback(null, { message: 'no such table' }, SHIPPED)).toBe(SHIPPED);
  });

  it('falls back when data is missing without an error', () => {
    expect(rowsOrFallback(null, null, SHIPPED)).toBe(SHIPPED);
    expect(rowsOrFallback(undefined, null, SHIPPED)).toBe(SHIPPED);
  });
});

// The rule lives in three server files that each read the table independently.
// It regressed in all three at once precisely because it was written out three
// times, so the shape is asserted here rather than trusted to review.
describe('the blog routes honour a deliberately empty table', () => {
  /**
   * Source with comments removed.
   *
   * Every file below carries a comment naming the expression that caused the
   * bug, so grepping the raw text matches the explanation and reports the fix
   * as the fault. Same guard, same reason, as the route sweep in cron.test.ts.
   */
  const read = (p: string) => readFileSync(path.join(process.cwd(), p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');

  it('strips comments before matching, so prose about the bug is not the bug', () => {
    // Anchored on the API route rather than the blog index: the index became a
    // server component, so `useState` is no longer there to prove the stripper
    // left real code behind.
    expect(read('src/app/api/blog/route.ts')).toContain('rowsOrFallback');
    expect(read('src/app/api/blog/route.ts')).not.toContain('deleting every post in /admin');
  });

  it('the listing API falls back on error, not on emptiness', () => {
    const src = read('src/app/api/blog/route.ts');
    // The map may be followed by a filter for removed articles (blogRemoved.ts);
    // what matters is that the fallback is keyed on `error`, not on length.
    expect(src).toMatch(/rowsOrFallback\(data\?\.map\(dbToPost\)(\.filter\([^)]*\)\))?, error, STATIC_POSTS\)/);
    // `!data?.length` is the exact expression that made deletion a no-op.
    expect(src).not.toContain('!data?.length');
  });

  it('the article API asks for maybeSingle, so "no rows" is not an error', () => {
    const src = read('src/app/api/blog/[slug]/route.ts');
    // .single() reports a missing row as an error, which is indistinguishable
    // from the database being down — and that is the one distinction this
    // route has to make.
    expect(src).toContain('.maybeSingle()');
    expect(src).not.toMatch(/\.single\(\)/);
  });

  it('the article API 404s a post the database does not have', () => {
    expect(read('src/app/api/blog/[slug]/route.ts')).toMatch(/if\s*\(\s*!error\s*&&\s*!data\s*\)/);
  });

  it('the sitemap lists no blog URLs when there are no posts', () => {
    // Listing the built-in six against an empty table points Google at six
    // 404s, which is worse than listing nothing.
    //
    // Scoped to the blog block: the products block above it reads `data?.length`
    // and has the same shape, but the shop is a separate question and changing
    // it here would be a silent edit to what the store advertises.
    const src = read('src/app/sitemap.ts');
    const blogBlock = src.slice(src.indexOf("from('blog_posts')"));
    expect(blogBlock).not.toMatch(/if\s*\(\s*data\?\.length\s*\)/);
    expect(blogBlock).toMatch(/if\s*\(\s*data\s*\)/);
  });

  it('getProducts honours an emptied catalogue but still survives an outage', () => {
    const src = read('src/lib/productsServer.ts');
    expect(src).toContain('rowsOrFallback(data?.map(dbToProduct), error, STATIC_PRODUCTS)');
    // The expression that made "delete every product" a no-op on the storefront.
    expect(src).not.toContain('!data?.length');
    // The catch block must keep returning the built-in catalogue: an incident
    // at Supabase emptying the shop mid-order is the failure this guards.
    expect(src).toMatch(/catch\s*\{\s*return STATIC_PRODUCTS;/);
  });

  it('the storefront pages accept an empty catalogue instead of discarding it', () => {
    // These keep PRODUCTS as their initial state on purpose — they are client
    // components, so the seed is the server-rendered HTML and emptying it would
    // strip the catalogue out of the markup a crawler sees. The bug was never
    // the seed; it was throwing the response away when it came back empty.
    for (const p of ['src/app/shop/page.tsx', 'src/app/page.tsx', 'src/app/product/[id]/page.tsx']) {
      expect(read(p), p).not.toContain('d.products?.length');
    }
  });

  it('the product page cannot crash on an empty catalogue', () => {
    // `products[0]` is undefined once the catalogue is empty, and every hook
    // below reads it. The stand-in keeps the hook order stable and `found`
    // gates the render.
    const src = read('src/app/product/[id]/page.tsx');
    expect(src).toContain('const p = found ?? PRODUCTS[0]');
    expect(src).toMatch(/if\s*\(\s*!found\s*\)\s*\{/);
  });

  it('the sitemap drops product URLs for an emptied catalogue too', () => {
    const src = read('src/app/sitemap.ts');
    expect(src).not.toMatch(/if\s*\(\s*data\?\.length\s*\)/);
  });

  it('no blog surface seeds itself with the shipped posts', () => {
    // Seeding meant a deleted article still rendered. Both pages are server
    // components now and take their posts from the database, so the shipped
    // six must not appear in either, nor in the client half of the index.
    for (const p of [
      'src/app/blog/page.tsx',
      'src/app/blog/[slug]/page.tsx',
      'src/components/BlogIndex.tsx',
    ]) {
      expect(read(p), p).not.toMatch(/useState<Post\[\]>\(STATIC_POSTS\)/);
      expect(read(p), p).not.toMatch(/useState\(STATIC_POSTS\)/);
      expect(read(p), p).not.toContain('STATIC_POSTS');
      // The other half of the same bug: an empty response thrown away.
      expect(read(p), p).not.toContain('d.posts?.length');
    }
  });
});
