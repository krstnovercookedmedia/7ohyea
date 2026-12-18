import { describe, it, expect } from 'vitest';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ALL_REDIRECTS, EXACT_REDIRECTS, RETIRED_ROUTES, RETIRED_PRODUCT_IDS, PATTERN_REDIRECTS, HOST_REDIRECTS, WWW_DIRECT_REDIRECTS, CANONICAL_HOST } from './redirects';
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

/**
 * The 39 posts the Wix import actually created, read from the migrations.
 *
 * Static, so it runs in CI with no database — and the migration folder is the
 * source of truth anyway: a slug that isn't in there was never imported, so a
 * redirect naming it is a 301 into a 404 from the day it ships.
 */
function importedPostIds(): Set<string> {
  const dir = path.join(process.cwd(), 'supabase', 'migrations');
  const ids = new Set<string>();
  for (const f of readdirSync(dir)) {
    if (!/^2026_08_blog_import_wix_.*\.sql$/.test(f)) continue;
    const sql = readFileSync(path.join(dir, f), 'utf8');
    for (const m of sql.matchAll(/^\s*\('([a-z0-9-]+)'/gm)) ids.add(m[1]);
  }
  return ids;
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
      // Added from the real Search Console export, 2026-09-02. The five below
      // had NO rule of any kind and would have 404'd on cutover — no Wix
      // pattern covers them, because they are not products, categories or
      // posts, just pages with hand-made slugs.
      '/contact-7ohyea',        // 1176 impressions at position 2.26
      '/7oh-canada-blog',       // 940 impressions
      '/affilate-program',      // Wix's own typo — kept verbatim, it is the URL that ranks
      '/store-policy',
      '/blank',
      // The largest single product loss in the map, and it goes to /shop
      // because Grape no longer exists. Named so that restocking Grape is a
      // one-line change someone can find.
      '/product-page/buy-7oh-canada-15mg-tablet-grape',   // 2402 impressions, 73 clicks
      '/product-page/buy-7oh-canada-30mg-blue-raspberry-tablet', // 1700 impressions, 37 clicks
    ]) {
      expect(sources.has(s), `${s} is no longer redirected`).toBe(true);
    }
  });

  it('leaves no ranking URL from the export without a rule', () => {
    // 🔴 The whole point of the export. Every URL below was read off Search
    // Console (Performance → Pages, 12 months) and must resolve to something
    // real — either an exact rule, or a pattern whose destination genuinely
    // exists. A `/post/` slug that was never imported does NOT count: the
    // pattern would 301 it into a 404, which passes any checker that only
    // reads the first hop.
    const exact = new Set(EXACT_REDIRECTS.map(r => r.source));
    const imported = importedPostIds();
    const rankingButUncovered = [
      '/contact-7ohyea', '/7oh-canada-blog', '/affilate-program', '/store-policy', '/blank',
      '/post/mgm-15-vs-7-oh',
      '/post/navigating-pain-relief-the-key-differences-between-7-hydroxymitragynine-7oh-and-raw-kratom-powder',
      '/post/7-hydroxymitragynine-vs-traditional-opiates-a-deep-dive-into-pain-relief-effectiveness',
    ];
    for (const u of rankingButUncovered) {
      const slug = u.startsWith('/post/') ? u.replace('/post/', '') : null;
      const carriedByPattern = slug !== null && imported.has(slug);
      expect(exact.has(u) || carriedByPattern,
        `${u} ranks and nothing resolves it`).toBe(true);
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

  it('sends old post URLs at the article that replaced them, not the index', () => {
    // All 39 posts were imported keeping Wix's slugs, so the pattern maps each
    // old URL onto its own article. Pointing them at /blog instead would hand
    // Google a listing where it expected the page that earned the ranking.
    const post = PATTERN_REDIRECTS.find(r => r.source === '/post/:slug');
    expect(post?.destination).toBe('/blog/:slug');
  });

  it('names an individual post only when it points at one that was imported', () => {
    // A specific `/blog/<slug>` destination is a promise about one database row,
    // and /admin can delete any of them.
    //
    // This used to ban them outright. That was too absolute, and it forbade the
    // wrong thing: the `/post/:slug` pattern carries exactly the same exposure
    // for all 35 imported posts — delete one and its pattern redirect 404s too.
    // What the ban did prevent was naming a slug that never existed, which is
    // a 301 into a 404 from the day it ships. So assert THAT instead: every
    // named destination has to be a post the import migrations actually created.
    const named = ALL_REDIRECTS
      .filter(r => /^\/blog\/[^/?#]+$/.test(r.destination) && !r.destination.includes(':'));
    const imported = importedPostIds();
    expect(imported.size).toBeGreaterThan(30);
    for (const r of named) {
      const slug = r.destination.replace('/blog/', '');
      expect(imported.has(slug), `${r.source} → ${r.destination} names a post that was never imported`).toBe(true);
    }
  });

  it('still resolves the shipped post ids, which the fallback depends on', () => {
    // Not about redirects: `api/blog/[slug]` serves these when the database is
    // unreachable, and blogImages.ts keys their pictures off the same ids.
    // Renaming one silently breaks the outage fallback.
    const ids = shippedPostIds();
    expect([...ids].sort()).toEqual(
      // 'read-coa' was removed 2026-11-28 with the COA guide (blogRemoved.ts).
      ['kratom-sleep', 'start-low', 'storage', 'tolerance', 'what-is-7oh'],
    );
  });

  it('keeps an exact /post/ rule only where the pattern would 404', () => {
    // Fifteen used to sit in EXACT_REDIRECTS pointing the commercial slugs at
    // /shop, /learn and friends. That was right while the articles did not exist
    // here. Now each has its own page, and an exact rule placed above the
    // pattern would silently win and send the visitor to a section index.
    //
    // The exception, found in the Search Console export on 2026-09-02: three
    // ranking `/post/` URLs were never imported, so the pattern would 301 them
    // into a 404 — which passes any checker that only reads the first hop. Those
    // need naming. So the rule is not "none", it is "only where the pattern
    // cannot work": the source slug must NOT be an imported post.
    const imported = importedPostIds();
    for (const r of EXACT_REDIRECTS.filter(r => r.source.startsWith('/post/'))) {
      const slug = r.source.replace('/post/', '');
      expect(imported.has(slug), `${r.source} is already carried by /post/:slug — an exact rule above it only loses relevance`).toBe(false);
    }
  });

  it('still has the pattern that carries every old post URL', () => {
    // The single rule 39 exact entries collapsed into. Losing it drops the
    // whole old blog into 404s at once, which is why it is asserted by name.
    expect(ALL_REDIRECTS.some(r => r.source === '/post/:slug')).toBe(true);
  });
});

describe('host consolidation', () => {
  it('folds both .com hosts into the canonical domain', () => {
    expect(HOST_REDIRECTS.map(r => r.has[0].value).sort())
      .toEqual(['7ohyea.com', 'www.7ohyea.ca', 'www.7ohyea.com']);
  });

  it('folds the www of the canonical domain, where every ranking URL lives', () => {
    // Asserted separately and by name because it is the entry with real traffic
    // behind it: all 132 rows of the Search Console exports are on
    // `www.7ohyea.ca`, the homepage alone carrying 4,857 clicks. Without this,
    // whether the store serves one indexed copy or two depends entirely on a
    // Vercel domain setting rather than on anything in this repo.
    expect(HOST_REDIRECTS.some(r => r.has[0].value === `www.${CANONICAL_HOST}`)).toBe(true);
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

describe('no redirect lands on a product that is switched off', () => {
  // 🔴 An inactive product is dropped by getProducts(), so /product/<id> renders
  // "This product isn't available". Seven exact redirects pointed straight at
  // those pages — URLs Google already ranks, spending their ranking on nothing.
  // A 308 into a dead page is worse than no redirect at all.
  //
  // This cannot be derived: `active` lives in the database, and these ARE real
  // products, so the "destination is a real product" check below passes on them
  // happily. RETIRED_PRODUCT_IDS is maintained by hand and read here.
  it('sends retired products to /shop instead', () => {
    const bad = ALL_REDIRECTS
      .filter(r => RETIRED_PRODUCT_IDS.some(id => r.destination === `/product/${id}`))
      .map(r => `${r.source} → ${r.destination}`);
    expect(bad).toEqual([]);
  });

  it('keeps the retired list to ids that are real products', () => {
    // A typo here would silently stop guarding the product it was meant to
    // cover, and nothing else would notice.
    const ids = new Set(PRODUCTS.map(p => p.id));
    expect(RETIRED_PRODUCT_IDS.filter(id => !ids.has(id))).toEqual([]);
  });
});

describe('www reaches its page in one hop', () => {
  const byKey = (r: { source: string }) => r.source;
  it('has a www rule for every path rule, in the same order', () => {
    expect(WWW_DIRECT_REDIRECTS.map(byKey)).toEqual(ALL_REDIRECTS.map(byKey));
  });

  it('points at an absolute URL on the canonical host, never a path that would hop again', () => {
    for (const r of WWW_DIRECT_REDIRECTS) {
      expect(r.has).toEqual([{ type: 'host', value: `www.${CANONICAL_HOST}` }]);
      expect(new URL(r.destination).host).toBe(CANONICAL_HOST);
      expect(r.permanent).toBe(true);
    }
  });

  it('lands on the same page the apex rule does', () => {
    for (const [i, r] of WWW_DIRECT_REDIRECTS.entries()) {
      expect(r.destination).toBe(`${SITE_URL}${ALL_REDIRECTS[i].destination}`);
    }
  });

  it('sends the audited Wix URLs straight to their replacements', () => {
    const find = (src: string) => WWW_DIRECT_REDIRECTS.find(r => r.source === src)?.destination;
    expect(find('/product-page/buy-30mg-mgm15-tablet-cherry')).toBe(`${SITE_URL}/product/cherry-30`);
    expect(find('/category/buy-7oh-canada-products')).toBe(`${SITE_URL}/shop`);
    expect(find('/post/:slug')).toBe(`${SITE_URL}/blog/:slug`);
  });

  it('is wired into next.config.ts ahead of the generic host rule', () => {
    const cfg = readFileSync(path.join(__dirname, '..', '..', 'next.config.ts'), 'utf8');
    expect(cfg).toMatch(/\.\.\.WWW_DIRECT_REDIRECTS,\s*\.\.\.HOST_REDIRECTS,\s*\.\.\.ALL_REDIRECTS/);
  });
});
