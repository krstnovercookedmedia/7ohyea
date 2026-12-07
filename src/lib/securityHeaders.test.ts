import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The live site served ONLY Vercel's own `strict-transport-security` until
 * 2026-12-07 — measured on `/robots.txt` and on `/admin`, which meant the admin
 * login was framable. These guards exist because every one of these headers is
 * invisible from the application: nothing on any screen changes when one is
 * dropped, and the symptom only ever appears in somebody else's attack.
 */
const CONFIG = readFileSync(join(process.cwd(), 'next.config.ts'), 'utf8');

/** Comments here describe the very directives the checks look for. */
const code = CONFIG.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** The one CSP value, as written. */
const csp = (() => {
  const at = code.indexOf('Content-Security-Policy');
  expect(at, 'no Content-Security-Policy in next.config.ts').toBeGreaterThan(-1);
  const end = code.indexOf('].join("; ")', at);
  expect(end, 'CSP is no longer a joined array — re-anchor this test').toBeGreaterThan(at);
  return code.slice(at, end);
})();

describe('security headers', () => {
  it('sets all five on a catch-all route', () => {
    // `/:path*` matches `/` too. Verified in a browser across /, /shop, /cart,
    // /admin, /product/[id] and /blog — all five present on every one.
    expect(code).toMatch(/source:\s*"\/:path\*"/);
    for (const h of [
      'Content-Security-Policy',
      'X-Frame-Options',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ]) expect(code, `${h} is not set`).toContain(h);
  });

  it('closes clickjacking on /admin two ways', () => {
    expect(csp).toContain("frame-ancestors 'none'");
    expect(code).toMatch(/"X-Frame-Options",\s*value:\s*"DENY"/);
  });

  it('refuses sniffed content types', () => {
    expect(code).toMatch(/"X-Content-Type-Options",\s*value:\s*"nosniff"/);
  });

  // 🔴 The directive whose removal is silent AND expensive.
  it('keeps blob: in frame-src, or the admin cannot print a label', () => {
    // labelPrint.ts fetches the carrier PDF through our own proxy, makes a Blob
    // and points a hidden iframe at the blob: URL — which is the whole reason
    // the admin session token never goes in a query string. Without blob: the
    // label still gets BOUGHT and printing silently stops.
    // ⚠️ `[^"]`, never `[^;]`. The directives are separate string literals and
    // the `;` exists only in `.join("; ")` — so `[^;]*` runs straight on into
    // `worker-src 'self' blob:` and this passes with blob: gone from frame-src.
    // Mutation-verified: that spelling survived.
    expect(csp).toMatch(/"frame-src[^"]*blob:"/);
  });

  it('keeps Supabase reachable, or sign-in breaks for every customer', () => {
    // The browser talks to Supabase directly for auth.
    // Bounded to each directive's own string literal — see the frame-src note.
    expect(csp).toMatch(/"connect-src[^"]*https:\/\/\*\.supabase\.co/);
    expect(csp).toMatch(/"img-src[^"]*https:\/\/\*\.supabase\.co/);
  });

  it('blocks the injection classes that do NOT need inline to stop', () => {
    // script-src carries 'unsafe-inline' and therefore does not stop an
    // injected onerror= — `escapeText` in wixImport.ts is what does. These
    // four are the ones a CSP can still close, so they must not be dropped as
    // "the CSP does nothing anyway".
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toMatch(/default-src 'self'/);
  });

  it('never allows a wildcard or eval in script-src', () => {
    const line = csp.match(/script-src[^"]*/)?.[0] ?? '';
    expect(line, 'script-src is missing').toBeTruthy();
    expect(line).not.toContain("'unsafe-eval'");
    expect(line).not.toMatch(/\s\*/);
    expect(line).not.toContain('http:');
    // Same-origin plus the one third party the site actually loads.
    expect(line).toContain("'self'");
  });

  it('still carries the /_next/static noindex rule', () => {
    // A catch-all header block is exactly the edit that quietly displaces this
    // one, and it is the only thing keeping the client chunk — which inlines
    // SITE.etransferEmail — out of a search index.
    expect(code).toMatch(/source:\s*"\/_next\/static\/:path\*"/);
    expect(code).toMatch(/"X-Robots-Tag",\s*value:\s*"noindex"/);
  });

  it('never closes the bundle to crawlers via robots.txt', () => {
    // The dangerous-looking "stronger" fix. Blocking /_next/ stops Googlebot
    // rendering the storefront at all.
    const robots = readFileSync(join(process.cwd(), 'src/app/robots.ts'), 'utf8');
    expect(robots).not.toContain('_next');
  });
});
