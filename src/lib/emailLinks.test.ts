import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Links inside emails must be absolute.
 *
 * A relative path in an email has no base URL to resolve against — the client
 * simply has nothing to make it absolute WITH — so the link is dead on arrival.
 * It fails silently in the worst way: the campaign sends, the link renders as
 * normal blue text, and nobody discovers it until a recipient clicks.
 *
 * The unsubscribe link is the one that matters most. `NEXT_PUBLIC_SITE_URL || ''`
 * produced `/api/unsubscribe?e=…` whenever that variable was unset, and an
 * unsubscribe link that does not work is a CASL problem rather than a cosmetic
 * one.
 */
function routeFiles(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) routeFiles(p, out);
    else if (e === 'route.ts') out.push(p);
  }
  return out;
}

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('no email builds a link from an empty base', () => {
  const files = routeFiles(join(process.cwd(), 'src/app/api'));

  it('finds routes to check', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it("never falls back to '' when building a URL", () => {
    // Comments stripped first, so the prose describing this bug is not read as
    // the bug — the same guard cron.test.ts and dbFallback.test.ts use.
    const offenders = files.filter(f => /NEXT_PUBLIC_SITE_URL\s*\|\|\s*''/.test(strip(readFileSync(f, 'utf8'))));
    expect(offenders.map(f => f.replace(process.cwd() + '/', ''))).toEqual([]);
  });

  it('builds the unsubscribe link absolutely', () => {
    const src = strip(readFileSync(join(process.cwd(), 'src/app/api/admin/campaigns/route.ts'), 'utf8'));
    expect(src).toContain("absoluteUrl('/api/unsubscribe')");
  });

  it('builds the email template preview links absolutely', () => {
    const src = strip(readFileSync(join(process.cwd(), 'src/app/api/admin/email-templates/route.ts'), 'utf8'));
    expect(src).toContain("absoluteUrl('/shop')");
    expect(src).toContain("absoluteUrl('/cart')");
  });

  it('absoluteUrl itself can never return a bare path', () => {
    // It is built on a hardcoded SITE_URL rather than an env var, which is what
    // makes it safe to rely on here: there is no configuration state in which
    // it degrades to a relative link.
    const seo = readFileSync(join(process.cwd(), 'src/lib/seo.ts'), 'utf8');
    expect(seo).toMatch(/export const SITE_URL = 'https:\/\//);
    expect(strip(seo)).not.toContain('NEXT_PUBLIC_SITE_URL');
  });
});
