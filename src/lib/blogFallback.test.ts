import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { postsOrFallback } from './blogFallback';

const SHIPPED = [{ id: 'what-is-7oh' }, { id: 'start-low' }];

describe('postsOrFallback', () => {
  it('returns an empty list when the database says there are no posts', () => {
    // The bug this exists for: the owner deleted every post in /admin and the
    // site went on serving the six that ship in the codebase.
    expect(postsOrFallback([], null, SHIPPED)).toEqual([]);
  });

  it('returns the rows when there are some', () => {
    const rows = [{ id: 'imported' }];
    expect(postsOrFallback(rows, null, SHIPPED)).toBe(rows);
  });

  it('falls back when the query errored', () => {
    // An outage is not an answer. A blank blog during a Supabase incident is
    // worse than serving the copies that ship in the build.
    expect(postsOrFallback([], { message: 'connection refused' }, SHIPPED)).toBe(SHIPPED);
    expect(postsOrFallback(null, { message: 'no such table' }, SHIPPED)).toBe(SHIPPED);
  });

  it('falls back when data is missing without an error', () => {
    expect(postsOrFallback(null, null, SHIPPED)).toBe(SHIPPED);
    expect(postsOrFallback(undefined, null, SHIPPED)).toBe(SHIPPED);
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
    expect(read('src/app/blog/page.tsx')).toContain('useState');
    expect(read('src/app/blog/page.tsx')).not.toContain('deleted post kept rendering');
  });

  it('the listing API falls back on error, not on emptiness', () => {
    const src = read('src/app/api/blog/route.ts');
    expect(src).toContain('postsOrFallback(data?.map(dbToPost), error, STATIC_POSTS)');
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

  it('neither blog page seeds its state with the shipped posts', () => {
    // Seeding meant a deleted article still rendered — and on the listing it
    // also rendered in the server HTML, so the first paint advertised posts
    // that no longer existed.
    for (const p of ['src/app/blog/page.tsx', 'src/app/blog/[slug]/page.tsx']) {
      expect(read(p), p).not.toMatch(/useState<Post\[\]>\(STATIC_POSTS\)/);
      expect(read(p), p).not.toMatch(/useState\(STATIC_POSTS\)/);
      // The other half of the same bug: an empty response thrown away.
      expect(read(p), p).not.toContain('d.posts?.length');
    }
  });
});
