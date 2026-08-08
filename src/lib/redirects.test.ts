import { describe, it, expect } from 'vitest';
import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { ALL_REDIRECTS, EXACT_REDIRECTS, PATTERN_REDIRECTS } from './redirects';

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

  it('keeps the exact map ahead of the pattern fallbacks', () => {
    expect(ALL_REDIRECTS.slice(0, EXACT_REDIRECTS.length)).toEqual(EXACT_REDIRECTS);
    expect(ALL_REDIRECTS.slice(EXACT_REDIRECTS.length)).toEqual(PATTERN_REDIRECTS);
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
