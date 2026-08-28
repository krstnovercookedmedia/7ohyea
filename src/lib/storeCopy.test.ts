import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { PRODUCTS, FAQ } from './products';

/** Every source file under a directory, recursively. */
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const SRC = path.join(process.cwd(), 'src');

describe('no "flavoured" in customer-facing copy', () => {
  // Owner's call, 2026-08-28. The word is a claim about eating something, and it
  // sat directly under "not for human consumption" on every product card. The
  // live values live in `products.sub` in the database — see
  // 2026_08_products_drop_flavored.sql, which is what actually changes the site.
  // This guards the bootstrap array and the seeds, so a fresh project and the
  // outage fallback don't reintroduce it.

  it('is absent from every bundled product', () => {
    for (const p of PRODUCTS) {
      for (const field of [p.name, p.sub, p.blurb] as (string | undefined)[]) {
        expect(field ?? '', p.id).not.toMatch(/flavou?red/i);
      }
    }
  });

  it('leaves no dangling separator where it was removed', () => {
    // "Mid strength ·" reads worse than the word that was taken out.
    for (const p of PRODUCTS) {
      expect(p.sub ?? '', p.id).not.toMatch(/[·|,-]\s*$/);
    }
  });

  it('is absent from the FAQ', () => {
    for (const f of FAQ) {
      expect(`${f.q} ${f.a}`).not.toMatch(/flavou?r/i);
    }
  });

  it('is absent from the SQL seeds, which a fresh project would replay', () => {
    for (const f of ['supabase/schema.sql', 'supabase/bundle.sql']) {
      const src = readFileSync(path.join(process.cwd(), f), 'utf8');
      // The review-import statements quote customers verbatim and are left
      // alone on purpose, so this checks the product seed rows only.
      const productSeed = src.slice(src.indexOf('INSERT INTO public.products'), src.indexOf('INSERT INTO public.blog_posts'));
      expect(productSeed, f).not.toMatch(/flavou?red/i);
    }
  });

  it('does not touch the old Wix product URL, which is matched and never shown', () => {
    // '/product-page/7oh-30mg-single-tablet-assorted-fruit-flavors' is a URL
    // Google still has indexed. Renaming it to tidy the wording would break the
    // redirect and lose the page's ranking — the opposite of the intent.
    const src = readFileSync(path.join(SRC, 'lib/redirects.ts'), 'utf8');
    expect(src).toContain('/product-page/7oh-30mg-single-tablet-assorted-fruit-flavors');
  });

  it('has no other occurrence anywhere in src', () => {
    const offenders = walk(SRC)
      .filter(f => !f.endsWith('storeCopy.test.ts') && !f.endsWith(path.join('lib', 'redirects.ts')))
      .filter(f => /flavou?r/i.test(readFileSync(f, 'utf8')))
      .map(f => path.relative(process.cwd(), f));
    expect(offenders).toEqual([]);
  });
});

describe('turning the loyalty program off hides all of it', () => {
  // `loyalty_enabled` in site_content is the single switch, and the owner flips
  // it in /admin without a deploy. That only works while EVERY customer-facing
  // surface reads it — one ungated panel and "off" quietly means "off except
  // here", which is the same shape as the blog bug where deletion didn't stick.
  //
  // The server half is already enforced: quoteRedemption, awardOrderPoints, the
  // signup bonus, the review reward and the referral payout all return early on
  // `!cfg.enabled` (see loyalty.ts and loyalty.test.ts). This covers the UI.

  const callers = walk(SRC)
    .filter(f => !f.includes(`${path.sep}admin${path.sep}`))
    .filter(f => readFileSync(f, 'utf8').includes("'/api/loyalty'"))
    .map(f => path.relative(process.cwd(), f));

  it('finds the pages that ask for loyalty data', () => {
    // Fails loudly if the endpoint is renamed, rather than silently checking
    // nothing — an empty list would make every assertion below vacuous.
    expect(callers.length).toBeGreaterThanOrEqual(4);
  });

  it.each(callers)('%s gates its loyalty UI on enabled', f => {
    const src = readFileSync(path.join(process.cwd(), f), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    // Either it checks the field directly, or it maps it onto a local flag
    // (`on: !!d?.enabled`) that the render is gated on.
    expect(src, `${f} never reads 'enabled' from /api/loyalty`).toMatch(/d\??\.?\??enabled|d\?\.enabled|\.enabled/);
  });
});
