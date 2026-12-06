import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * What a crawler gets for the 39 imported articles.
 *
 * These are grep assertions, and that is a deliberate second choice: the pages
 * read from Supabase, the sandbox has no credentials for it, and a rendering
 * test would need a fake database to prove something whose whole point is the
 * real one. So the shape is enforced instead — server component, metadata from
 * the row, canonical present — because every one of those has already been
 * wrong once and each failure is invisible from the browser.
 */

const read = (p: string) => readFileSync(path.join(process.cwd(), p), 'utf8');

/**
 * Source with comments stripped.
 *
 * Both files explain in prose why they do NOT emit a publication date, so
 * grepping the raw text finds the explanation and reports the fix as the fault.
 * Same guard, same reason, as cron.test.ts and dbFallback.test.ts.
 */
const code = (p: string) => read(p)
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/[^\n]*/g, '');
const PAGE = 'src/app/blog/[slug]/page.tsx';
const LAYOUT = 'src/app/blog/[slug]/layout.tsx';

describe('a blog article is server-rendered', () => {
  it('is not a client component', () => {
    // It was one, holding the article in useState and fetching it in an effect,
    // so the server sent a skeleton and the words appeared only after
    // JavaScript ran. On 39 articles whose entire value is search traffic that
    // is the age-gate bug again, on the pages least able to afford it.
    const src = read(PAGE);
    expect(src.trimStart().startsWith("'use client'")).toBe(false);
    expect(src).not.toMatch(/\buseState\s*[(<]/);
    expect(src).not.toMatch(/\buseEffect\s*\(/);
  });

  it('reads the post on the server and renders its body', () => {
    const src = read(PAGE);
    expect(src).toContain('await getPost(');
    expect(src).toContain('dangerouslySetInnerHTML');
  });

  it('404s a post the database does not have', () => {
    // Rather than serving a hardcoded copy. Six article bodies used to sit
    // inline in this file and were served for any matching slug, which is how
    // posts deleted in /admin stayed on the site.
    const src = read(PAGE);
    expect(src).toMatch(/if\s*\(\s*!post\s*\)\s*return\s+notFound\(\)/);
    expect(src, 'article bodies are inlined in the page again').not.toContain('ARTICLE_BODIES');
  });

  it('carries Article structured data', () => {
    expect(read(PAGE)).toContain("'@type': 'BlogPosting'");
  });

  it('claims no publication date it cannot know', () => {
    // created_at is the import timestamp, so datePublished would date all 39
    // articles to the same afternoon. Google takes a stated date at face value
    // and treats a missing one as unknown, so absent beats wrong.
    expect(code(PAGE)).not.toContain('datePublished');
    expect(code(LAYOUT)).not.toContain('publishedTime:');
  });
});

describe('the blog index is server-rendered and has its own metadata', () => {
  const INDEX = 'src/app/blog/page.tsx';

  it('is not a client component', () => {
    // It was, holding the list in state and fetching it in an effect, so the
    // HTML a crawler received listed no articles and linked to none of them.
    // This page is the main internal route to all 39, and internal links are
    // how a crawler finds and weighs them.
    const src = read(INDEX);
    expect(src.trimStart().startsWith("'use client'")).toBe(false);
    expect(src).toContain('await getPublishedPostsResult()');
  });

  it('has a title, description and canonical of its own', () => {
    // There was no layout.tsx beside it, so /blog inherited the root title and
    // shipped with no description and no canonical at all.
    //
    // Now that the listing pages ten at a time, this is generateMetadata rather
    // than a static export: each page carries its own title and canonicalises
    // to ITSELF. Canonicalising pages 2–4 back at /blog would tell Google they
    // are duplicates, which is how the 28 articles listed only on those pages
    // stop being crawled from here.
    const src = read(INDEX);
    expect(src).toContain('export async function generateMetadata');
    expect(src).toMatch(/title = page > 1 \? `Blog \(page \$\{page\}\)` : 'Blog'/);
    expect(src).toContain('description: DESCRIPTION');
    expect(src).toContain('absoluteUrl(pageHref(page))');
    expect(src).toContain('canonical: url');
  });

  it('tells an empty blog apart from a failed read', () => {
    // Identical in an empty array, and they must not read the same to a
    // visitor: one is a state the owner chose, the other a fault to retry.
    expect(read(INDEX)).toContain('loadFailed={!ok}');
  });
});

describe('article metadata comes from the row, not a hardcoded list', () => {
  it('looks the post up instead of consulting a map', () => {
    // The map held the six posts that shipped in the codebase. Those were
    // deleted and 39 imported, so it named nothing that existed and missed
    // everything that did — every article resolved to `{ title: 'Blog' }`.
    const src = read(LAYOUT);
    expect(src).toContain('await getPost(');
    expect(src, 'a hardcoded post map is back in the layout')
      .not.toMatch(/const POSTS\s*:/);
  });

  it('sets a description and a canonical URL', () => {
    const src = read(LAYOUT);
    expect(src).toContain('description: post.excerpt');
    expect(src).toContain('alternates: { canonical: url }');
  });

  it('awaits params, which is what broke this once already', () => {
    // `params` is a Promise in Next 15+. Read synchronously it is undefined,
    // so the lookup missed on every article while TypeScript accepted it.
    expect(read(LAYOUT)).toMatch(/const \{ slug \} = await params/);
  });

  it('keeps the PAGE title bare while og:title carries the brand', () => {
    // The root layout applies `template: '%s — 7OHYEA'`, so a page title
    // holding the brand renders it twice. og:title is not templated, so it
    // carries the brand deliberately — the two are correctly different here,
    // which is why both are asserted rather than just the absence of one.
    const src = code(LAYOUT);
    // Bare, through the search-title override map (blogSeoTitle.ts), which
    // falls back to the article title and never adds the brand.
    expect(src).toMatch(/title: blogSeoTitle\(slug, post\.title\),/);
    expect(src).toMatch(/title: `\$\{post\.title\} — 7OHYEA`/);
  });
});

describe('blog search-title overrides', () => {
  it('stay bare and land at 45-60 characters once the template adds the brand', async () => {
    const { BLOG_SEO_TITLES, blogSeoTitle } = await import('./blogSeoTitle');
    for (const t of Object.values(BLOG_SEO_TITLES)) {
      expect(t).not.toMatch(/7OHYEA/);
      const full = `${t} — 7OHYEA`;
      expect(full.length).toBeGreaterThanOrEqual(45);
      expect(full.length).toBeLessThanOrEqual(60);
    }
    expect(blogSeoTitle('some-other-post', 'Original title')).toBe('Original title');
  });
});
