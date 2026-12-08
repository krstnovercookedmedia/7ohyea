import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { REMOVED_BLOG_SLUGS, FRENCH_BLOG_SLUGS, isRemovedBlogSlug } from './blogRemoved';
import { RETIRED_ROUTES, ALL_REDIRECTS } from './redirects';

// Owner, 2026-11-28: the COA guide article is removed from the blog entirely.
const root = join(__dirname, '..', '..');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const read = (f: string) => strip(readFileSync(join(root, f), 'utf8'));

describe('removed blog articles', () => {
  it('covers the COA guide and its built-in copy', () => {
    expect(REMOVED_BLOG_SLUGS).toEqual(expect.arrayContaining(['how-to-read-coa', 'read-coa']));
    expect(isRemovedBlogSlug('how-to-read-coa')).toBe(true);
    expect(isRemovedBlogSlug('storage')).toBe(false);
  });

  it.each([
    ['src/lib/blogPost.ts', /if \(isRemovedBlogSlug\(slug\)\) return null;/],
    ['src/lib/blogPost.ts', /\.filter\(p => !isRemovedBlogSlug\(p\.id\)\)/],
    ['src/app/api/blog/route.ts', /\.filter\(p => !isRemovedBlogSlug\(p\.id\)\)/],
    ['src/app/api/blog/[slug]/route.ts', /if \(isRemovedBlogSlug\(slug\)\) return NextResponse\.json\(\{ error: 'Not found' \}, \{ status: 404 \}\)/],
    ['src/app/sitemap.ts', /!isRemovedBlogSlug\(slug\)/],
  ])('%s drops removed articles', (f, re) => {
    expect(read(f)).toMatch(re);
  });

  it('no built-in fallback copy of a removed article survives', () => {
    for (const f of ['src/app/api/blog/route.ts', 'src/app/api/blog/[slug]/route.ts', 'src/app/sitemap.ts', 'src/lib/blogImages.ts']) {
      for (const slug of REMOVED_BLOG_SLUGS) expect(read(f)).not.toContain(`'${slug}'`);
    }
  });

  it('every removed URL, and the old Wix URL, redirects to /blog — ahead of the /post/ pattern', () => {
    const want = ['/blog/how-to-read-coa', '/blog/read-coa', '/post/how-to-read-coa'];
    for (const src of want) {
      const r = RETIRED_ROUTES.find(x => x.source === src);
      expect(r?.destination).toBe('/blog');
      const first = ALL_REDIRECTS.findIndex(x => x.source === src);
      const pattern = ALL_REDIRECTS.findIndex(x => x.source === '/post/:slug');
      expect(first).toBeLessThan(pattern);
    }
  });

  it('all 43 French posts are removed, redirected and deleted', () => {
    expect(FRENCH_BLOG_SLUGS).toHaveLength(43);
    expect(new Set(FRENCH_BLOG_SLUGS).size).toBe(43);
    const sql = readFileSync(join(root, 'supabase/migrations/2026_12_remove_french_blog_posts.sql'), 'utf8');
    const pattern = ALL_REDIRECTS.findIndex(x => x.source === '/post/:slug');
    for (const slug of FRENCH_BLOG_SLUGS) {
      expect(isRemovedBlogSlug(slug)).toBe(true);
      expect(sql).toContain(`'${slug}'`);
      for (const src of [`/blog/${slug}`, `/post/${slug}`]) {
        expect(RETIRED_ROUTES.find(x => x.source === src)?.destination).toBe('/blog');
        expect(ALL_REDIRECTS.findIndex(x => x.source === src)).toBeLessThan(pattern);
      }
    }
  });

  it('the migration deletes the rows', () => {
    const f = join(root, 'supabase/migrations/2026_11_remove_coa_blog_post.sql');
    expect(existsSync(f)).toBe(true);
    expect(readFileSync(f, 'utf8')).toMatch(/delete from public\.blog_posts where id in \('how-to-read-coa', 'read-coa'\)/);
  });
});

describe('city and category pages carry no "on request" COA wording', () => {
  it.each(['src/lib/cities.ts', 'src/app/7oh-tablets/page.tsx'])('%s never says a certificate is available on request', f => {
    expect(read(f)).not.toMatch(/\brequest\b/i);
  });
});
