import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it, expect } from 'vitest';
import { SITE_URL, absoluteUrl } from './seo';

/**
 * 🔴 No file may fall back to a non-production origin.
 *
 * Found live on launch day: the order-received email built its "Pay by card"
 * button from `process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.vercel.app'`.
 * With the variable unset that is the PREVIEW origin — which carries Vercel
 * Authentication — so a customer clicking **Pay** reached a Vercel login page
 * and could not pay at all. Every other fallback in the codebase named the real
 * domain; this one was the outlier, and nothing failed loudly.
 *
 * `SITE_URL` in `seo.ts` is a constant for exactly this reason: the origin is
 * not a per-call-site decision. This sweep is what stops the next hand-rolled
 * `process.env.… || '…'` from re-introducing it.
 */

const SRC = join(__dirname, '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

/** Comments first — the prose above and below describes the bug verbatim. */
const strip = (s: string) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the site origin is decided in one place', () => {
  const files = walk(SRC);

  it('🔴 nothing falls back to a *.vercel.app origin', () => {
    const offenders: string[] = [];
    for (const f of files) {
      const code = strip(readFileSync(f, 'utf8'));
      // A quoted origin, not a mention. `robots.ts` and `redirects.ts` discuss
      // `*.vercel.app` in prose, and comments are already stripped.
      if (/['"`]https?:\/\/[^'"`]*\.vercel\.app/.test(code)) offenders.push(relative(SRC, f));
    }
    expect(offenders, `hardcoded preview origin in: ${offenders.join(', ')}`).toEqual([]);
  });

  it('⚠️ nothing falls back to localhost in a path a CUSTOMER can reach', () => {
    // A localhost link in a customer email is as dead as a preview one. The
    // cron routes are excluded: they are internal, and one already uses it
    // deliberately for local runs.
    const offenders: string[] = [];
    for (const f of files) {
      const rel = relative(SRC, f);
      if (rel.includes(join('api', 'cron'))) continue;
      const code = strip(readFileSync(f, 'utf8'));
      if (/['"`]https?:\/\/localhost/.test(code)) offenders.push(rel);
    }
    expect(offenders, `localhost origin in: ${offenders.join(', ')}`).toEqual([]);
  });

  it('the order email builds its pay link from absoluteUrl()', () => {
    // Named specifically because this is the one that shipped broken, and the
    // link is the customer's only route to paying for an order already placed.
    //
    // ⚠️ It reads `orderEmails.ts`, not the orders route. The builder was
    // extracted there on 2026-09-18 so the admin's Resend button sends the same
    // email rather than a second copy of it — the property this test exists for
    // is unchanged and moved with the code, which is why the assertion moved in
    // the same change rather than being deleted.
    const code = strip(readFileSync(join(SRC, 'lib', 'orderEmails.ts'), 'utf8'));
    //
    // ⚠️ Matched on the CALL, not the exact argument, since 2026-12-05: the
    // path now carries the order number so `/pay` can tell an already-paid
    // customer apart from one who still owes. The property — the origin comes
    // from `absoluteUrl` and no call site invents its own fallback — is
    // unchanged, and the order number is pinned on its own line below.
    expect(code).toMatch(/absoluteUrl\(`\/pay\?order=\$\{encodeURIComponent\(orderNumber\)\}`\)/);
    expect(code).not.toMatch(/NEXT_PUBLIC_SITE_URL\s*\|\|/);
    // And the route it came out of must not grow its own copy back.
    const route = strip(readFileSync(join(SRC, 'app', 'api', 'orders', 'route.ts'), 'utf8'));
    expect(route).not.toMatch(/NEXT_PUBLIC_SITE_URL\s*\|\|/);
  });
});

describe('absoluteUrl', () => {
  it('names the production domain', () => {
    expect(SITE_URL).toBe('https://7ohyea.ca');
    expect(absoluteUrl('/pay')).toBe('https://7ohyea.ca/pay');
  });

  it('⚠️ does not double the slash', () => {
    // `absoluteUrl('')` ends in a slash, so `${absoluteUrl('')}/pay` yields
    // `//pay`. Pass the path in instead — which is why the fix above is
    // `absoluteUrl('/pay')` and not a base plus a concatenation.
    expect(absoluteUrl('/pay')).not.toContain('//pay');
    expect(absoluteUrl('pay')).toBe('https://7ohyea.ca/pay');
  });

  it('🔴 is the APEX, not www', () => {
    // The sitemap, every canonical tag and HOST_REDIRECTS all commit to the
    // apex, and `www.7ohyea.ca` 308s to it. Pointing links at `www` would send
    // every customer through a redirect, and inverting the rule to match would
    // be a redirect loop.
    expect(SITE_URL).not.toContain('www.');
  });
});
