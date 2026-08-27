import { describe, it, expect } from 'vitest';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ALL_REDIRECTS, EXACT_REDIRECTS, RETIRED_ROUTES, PATTERN_REDIRECTS, HOST_REDIRECTS, CANONICAL_HOST } from './redirects';
import { PRODUCTS } from './products';
import { SITE_URL } from './seo';

// A broken redirect map fails in the worst way available: silently, on exactly
// the URLs that used to rank, discovered weeks later in Search Console. None of
// this can be caught by looking at the site, so it is checked here instead.

/** Every route this site actually serves, read off the filesystem. */
function realRoutes(): string[] {
  const appDir = path.join(process.cwd(), 'src', 'app');
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('(') || entry.name === 'api') continue;
      const seg = entry.name;
      const routePath = `${prefix}/${seg}`;
      if (existsSync(path.join(dir, seg, 'page.tsx'))) out.push(routePath);
      walk(path.join(dir, seg), routePath);
    }
  };
  if (existsSync(path.join(appDir, 'page.tsx'))) out.push('/');
  walk(appDir, '');
  return out;
}

/** `/product/[id]` → matches `/product/anything`. */
function routeMatches(route: string, target: string): boolean {
  const rx = new RegExp('^' + route.replace(/\[\.\.\.[^\]]+\]/g, '.+').replace(/\[[^\]]+\]/g, '[^/]+') + '$');
  return rx.test(target);
}

describe('redirect map', () => {
  it('has no duplicate sources', () => {
    // Next matches in order, so a duplicate means the second is dead code and
    // whoever added it thinks a URL is handled when it isn't.
    const seen = new Map<string, number>();
    for (const r of ALL_REDIRECTS) seen.set(r.source, (seen.get(r.source) ?? 0) + 1);
    expect([...seen].filter(([, n]) => n > 1).map(([s]) => s)).toEqual([]);
  });

  it('never redirects a path to itself', () => {
    expect(ALL_REDIRECTS.filter(r => r.source === r.destination)).toEqual([]);
  });

  it('has no chains — a source is never also a destination', () => {
    // a → b → c loses signal at every hop and Next does not collapse them.
    const sources = new Set(ALL_REDIRECTS.map(r => r.source));
    const chained = ALL_REDIRECTS.filter(r => sources.has(r.destination));
    expect(chained.map(r => `${r.source} → ${r.destination}`)).toEqual([]);
  });

  it('uses absolute paths on both sides', () => {
    for (const r of ALL_REDIRECTS) {
      expect(r.source.startsWith('/'), r.source).toBe(true);
      expect(r.destination.startsWith('/'), r.destination).toBe(true);
    }
  });

  it('points every destination at a route that exists', () => {
    // The failure this prevents: a 301 to a 404, which is worse than the 404 it
    // replaced because it looks handled.
    const routes = realRoutes();
    for (const r of ALL_REDIRECTS) {
      const dest = r.destination.split('?')[0].replace(/\/$/, '') || '/';
      const ok = routes.some(route => routeMatches(route, dest));
      expect(ok, `${r.source} → ${r.destination} (no such route)`).toBe(true);
    }
  });

  it('never shadows a route this site already serves', () => {
    // A redirect on a live path would make that page unreachable.
    const routes = realRoutes();
    for (const r of PATTERN_REDIRECTS) {
      const literal = r.source.split('/:')[0];
      if (literal === '' || literal === '/') continue;
      expect(routes.includes(literal), `${r.source} shadows the real route ${literal}`).toBe(false);
    }
  });

  it('is permanent unless something deliberately says otherwise', () => {
    // Temporary redirects pass no signal. If one is ever wanted, this test
    // should be edited alongside it so the choice is visible in the diff.
    expect(ALL_REDIRECTS.filter(r => !r.permanent)).toEqual([]);
  });

  it('keeps the literal maps ahead of the pattern fallbacks', () => {
    const retiredAt = EXACT_REDIRECTS.length;
    const patternsAt = retiredAt + RETIRED_ROUTES.length;
    expect(ALL_REDIRECTS.slice(0, retiredAt)).toEqual(EXACT_REDIRECTS);
    expect(ALL_REDIRECTS.slice(retiredAt, patternsAt)).toEqual(RETIRED_ROUTES);
    expect(ALL_REDIRECTS.slice(patternsAt)).toEqual(PATTERN_REDIRECTS);
  });

  it('does not retire a route that still exists', () => {
    // A retired path that still has a page.tsx would be served by the redirect
    // and the page would be dead code — or worse, someone re-adds the page and
    // cannot work out why it never renders.
    const routes = realRoutes();
    for (const r of RETIRED_ROUTES) {
      expect(routes.includes(r.source), `${r.source} is redirected but still has a page`).toBe(false);
    }
  });

  it('never lets an earlier pattern swallow a later literal source', () => {
    // The ordering rule that actually bites. Next matches in array order, so a
    // broad pattern placed above a specific path makes that path unreachable —
    // and it fails silently, sending a URL somewhere plausible-but-wrong.
    // Note this is NOT the same as "exact vs pattern": /store is a literal that
    // lives in the pattern list, which is why checking for a ':' is not enough.
    const toRegex = (src: string) =>
      new RegExp('^' + src
        .replace(/:[A-Za-z]+\*/g, '.*')
        .replace(/:[A-Za-z]+/g, '[^/]+') + '$');

    for (let i = 0; i < ALL_REDIRECTS.length; i++) {
      const earlier = ALL_REDIRECTS[i];
      if (!earlier.source.includes(':')) continue;
      const rx = toRegex(earlier.source);
      for (let j = i + 1; j < ALL_REDIRECTS.length; j++) {
        const later = ALL_REDIRECTS[j];
        if (later.source.includes(':')) continue;
        expect(rx.test(later.source),
          `"${earlier.source}" at ${i} swallows "${later.source}" at ${j}`).toBe(false);
      }
    }
  });
});

describe('exact product mappings', () => {
  const ids = new Set(PRODUCTS.map(p => p.id));

  it('sends every mapped Wix product at a product that exists', () => {
    // The "points every destination at a route that exists" test above cannot
    // catch this: /product/[id] is a dynamic route, so it matches
    // /product/anything-at-all. A retired or mistyped id passes that check and
    // 301s a ranking URL straight into a 404 — which reads as handled in every
    // tool that only follows the first hop.
    for (const r of ALL_REDIRECTS) {
      const m = /^\/product\/([^/?#]+)$/.exec(r.destination);
      if (!m) continue;
      expect(ids.has(m[1]), `${r.source} → ${r.destination} (no such product)`).toBe(true);
    }
  });

  it('keeps the Wix slugs distinct from our own product ids', () => {
    // A Wix slug that happened to equal one of our ids would mean the exact rule
    // and the real route collide.
    for (const r of EXACT_REDIRECTS) {
      const slug = r.source.split('/').pop()!;
      expect(ids.has(slug), `${r.source} collides with a product id`).toBe(false);
    }
  });

  it('covers the product pages known to be indexed', () => {
    // Named explicitly so that removing one is a deliberate edit rather than a
    // silent regression. These are the URLs search results show for the old
    // site; each is a page that ranks today.
    const sources = new Set(EXACT_REDIRECTS.map(r => r.source));
    for (const s of [
      '/product-page/buy-7oh-canada-50mg-tablet-orange',
      '/product-page/buy-7oh-canada-30mg-strawberry-lime-tablet',
      '/product-page/buy-7oh-tablets-canada-30mg-lime',
      '/product-page/buy-30mg-mgm15-tablet-cherry',
      '/product-page/buy-7oh-canada-93-pure-powder',
      '/category/buy-7oh-canada-products',
      '/about-7oh',
      '/shipping-returns-7ohyea',
    ]) {
      expect(sources.has(s), `${s} is no longer redirected`).toBe(true);
    }
  });

  it('places the exact rules ahead of the pattern that would swallow them', () => {
    // /product-page/:slug and /category/:slug both match these sources. Next
    // serves the first rule that fits, so if the order ever inverts every
    // product lands on /shop while these lines sit here looking correct.
    const patternAt = ALL_REDIRECTS.findIndex(r => r.source === '/product-page/:slug');
    for (const r of EXACT_REDIRECTS) {
      if (!r.source.startsWith('/product-page/')) continue;
      expect(ALL_REDIRECTS.indexOf(r), `${r.source} is shadowed`).toBeLessThan(patternAt);
    }
  });
});

describe('exact blog post mappings', () => {
  /**
   * The post ids `api/blog/[slug]` will serve without a database.
   *
   * Read from that route rather than from a shared constant because that file
   * is what actually decides whether the URL 404s — it answers from the DB
   * first and falls back to this list. A post written in /admin would also
   * resolve, but nothing here may depend on a row existing: redirects ship in
   * the build and the database is edited independently of it.
   */
  function shippedPostIds(): Set<string> {
    const src = readFileSync(path.join(process.cwd(), 'src/app/api/blog/[slug]/route.ts'), 'utf8');
    const block = src.slice(src.indexOf('const STATIC_POSTS'));
    return new Set([...block.matchAll(/\{\s*id:\s*'([^']+)'/g)].map(m => m[1]));
  }

  it('never sends a redirect at an individual blog post', () => {
    // A post exists only while its row does — /admin can delete any of them and
    // the site now honours that, so the URL 404s. A redirect is permanent and
    // cached hard, so its destination has to be guaranteed by the build.
    // /blog itself is a real page and stays allowed; /blog/<slug> does not.
    const dbBacked = ALL_REDIRECTS.filter(r => /^\/blog\/[^/?#]+$/.test(r.destination));
    expect(dbBacked.map(r => `${r.source} → ${r.destination}`)).toEqual([]);
  });

  it('still resolves the shipped post ids, which the fallback depends on', () => {
    // Not about redirects: `api/blog/[slug]` serves these when the database is
    // unreachable, and blogImages.ts keys their pictures off the same ids.
    // Renaming one silently breaks the outage fallback.
    const ids = shippedPostIds();
    expect([...ids].sort()).toEqual(
      ['kratom-sleep', 'read-coa', 'start-low', 'storage', 'tolerance', 'what-is-7oh'],
    );
  });

  it('covers the old blog posts that have a real counterpart here', () => {
    // Named with their destinations so a change is a deliberate edit rather
    // than a silent regression. Without these the /post/:slug fallback sends
    // each to the blog index, which passes far less than a page that actually
    // answers the question the URL was ranking for.
    const map = new Map(EXACT_REDIRECTS.map(r => [r.source, r.destination]));
    for (const [source, destination] of [
      ['/post/what-is7-hydroxymitragynine-7oh-a-complete-research-guide-for-canada', '/learn'],
      ['/post/how-to-read-coa', '/learn'],
      ['/post/custom-7oh-dosage', '/learn'],
      ['/post/can-you-order-7oh-online-in-canada-right-now-a-2026-legal-and-safety-guide', '/legality'],
      ['/post/bulk-7-hydroxymitragynine-purchasing', '/wholesale'],
      ['/post/mgm-15', '/product/cherry-30'],
      ['/post/best-7oh-tablets', '/shop'],
    ]) {
      expect(map.get(source), `${source} no longer redirects to ${destination}`).toBe(destination);
    }
  });

  it('places them ahead of the /post/:slug pattern that would swallow them', () => {
    const patternAt = ALL_REDIRECTS.findIndex(r => r.source === '/post/:slug');
    expect(patternAt).toBeGreaterThan(-1);
    for (const r of EXACT_REDIRECTS) {
      if (!r.source.startsWith('/post/')) continue;
      expect(ALL_REDIRECTS.indexOf(r), `${r.source} is shadowed`).toBeLessThan(patternAt);
    }
  });
});

describe('host consolidation', () => {
  it('folds both .com hosts into the canonical domain', () => {
    expect(HOST_REDIRECTS.map(r => r.has[0].value).sort())
      .toEqual(['7ohyea.com', 'www.7ohyea.com']);
  });

  it('never redirects the canonical host, which would loop forever', () => {
    for (const r of HOST_REDIRECTS) {
      expect(r.has[0].value).not.toBe(CANONICAL_HOST);
    }
  });

  it('preserves the path instead of dumping every alias URL on the homepage', () => {
    // Google reads a mass redirect to / as a soft 404 and passes nothing, so
    // this is the difference between consolidating .com and discarding it.
    for (const r of HOST_REDIRECTS) {
      expect(r.source).toBe('/:path*');
      expect(r.destination).toBe(`${SITE_URL}/:path*`);
      expect(r.permanent).toBe(true);
    }
  });

  it('agrees with the canonical origin the rest of the app publishes', () => {
    // If these drift, an alias host 301s somewhere whose canonical tag names a
    // third address — the same class of bug this consolidation exists to fix.
    expect(CANONICAL_HOST).toBe(new URL(SITE_URL).host);
    for (const r of HOST_REDIRECTS) {
      expect(new URL(r.destination.replace('/:path*', '/')).host).toBe(CANONICAL_HOST);
    }
  });

  it('leaves preview deploys alone so they stay verifiable', () => {
    const hosts = HOST_REDIRECTS.map(r => r.has[0].value);
    for (const h of hosts) expect(h).not.toContain('vercel.app');
  });
});
