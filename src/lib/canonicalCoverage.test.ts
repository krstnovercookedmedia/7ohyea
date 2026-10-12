// 🔴 EVERY PAGE THE SITEMAP ASKS GOOGLE TO INDEX MUST STATE ITS OWN CANONICAL.
//
// Three were missing when this was written — `/`, `/about` and `/privacy`. An
// external SEO crawl reported the first two; the third was listed for indexing
// and stated no canonical, and nothing here had ever looked.
//
// 🔑 THE LIST IS DERIVED FROM `sitemap.ts`, NOT WRITTEN OUT HERE. A
// hand-maintained list of routes standing next to the routes it checks is the
// `okService()` failure this repo has recorded twice: it stops covering the
// thing it names the moment a page is added, and the page most likely to be
// forgotten is the one most likely to be missing a canonical. Adding a route to
// the sitemap now enrols it here on the same line.
//
// ⚠️ Scoped to the sitemap deliberately. `/cart`, `/account` and `/admin` are
// noindex and robots-disallowed; a sweep over every `page.tsx` would fail on
// them and get loosened until it caught nothing.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

const SRC = new URL('../', import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, SRC), 'utf8');

const sitemap = read('app/sitemap.ts');

/**
 * The static routes `sitemap.ts` publishes, read off its own `${BASE}/…`
 * template literals. `{ url: BASE, … }` is the home page and is picked up
 * separately, since it carries no path to match.
 */
function sitemapRoutes(): string[] {
  const paths = [...sitemap.matchAll(/url:\s*`\$\{BASE\}(\/[a-z-]+)`/g)].map(m => m[1]);
  return ['/', ...paths];
}

/** Where a route's metadata can live: its own layout, or its page. */
function metadataFiles(route: string): string[] {
  const dir = route === '/' ? 'app' : `app${route}`;
  return [`${dir}/layout.tsx`, `${dir}/page.tsx`]
    .filter(rel => existsSync(new URL(rel, SRC)));
}

describe('canonical coverage over the sitemap', () => {
  const routes = sitemapRoutes();

  it('found the sitemap it is meant to be reading', () => {
    // A derived list that silently came back empty would make every assertion
    // below pass against anything — the guard that matched nothing, which this
    // repo has shipped more than once. These three are the stable ones.
    expect(routes.length).toBeGreaterThanOrEqual(10);
    expect(routes).toContain('/');
    expect(routes).toContain('/shop');
    expect(routes).toContain('/privacy');
  });

  for (const route of sitemapRoutes()) {
    it(`${route} states a canonical`, () => {
      const files = metadataFiles(route);
      expect(files.length, `no layout.tsx or page.tsx for ${route}`).toBeGreaterThan(0);
      const declared = files.some(rel => /alternates:\s*\{[^}]*canonical/.test(read(rel)));
      expect(
        declared,
        `${route} is in the sitemap but sets no alternates.canonical — Google picks which URL is the page`,
      ).toBe(true);
    });
  }
});

describe('the home page, which had none and matters most', () => {
  const root = read('app/layout.tsx');

  it('the root layout sets it', () => {
    // Not inherited from anywhere: this is the top of the tree. Every child
    // route that sets its own overrides it, which is what the others do.
    expect(root).toMatch(/alternates:\s*\{\s*canonical:\s*'\/'\s*\}/);
  });

  it('resolves it through metadataBase rather than naming the host again', () => {
    // `7ohyea.ca` is already written out in four files. A second absolute URL
    // here is a fifth place to edit if the domain moves, and the one most
    // likely to be missed — it is correct-looking either way.
    expect(root).toMatch(/metadataBase:\s*new URL\('https:\/\/7ohyea\.ca'\)/);
    expect(root).not.toMatch(/canonical:\s*'https?:/);
  });
});
