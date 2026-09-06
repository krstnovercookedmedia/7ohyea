// Every product must be reachable from /shop's filters.
//
// 🔴 This is the bug these guard, and it had been live for a while: the filter
// chips were two hardcoded arrays, the catalogue grew past them, and by the
// time anyone noticed, `powder` (5 products), `sr17018` (2) and the 80 mg
// tablet had no chip at all. They existed, they had pages, they were in the
// sitemap — and there was no way to click to them. Nothing failed; they were
// just gone from the shop.
//
// /shop now derives its chips from the products it actually has, so a new
// category can no longer be missing a chip. What it CAN still be is missing a
// LABEL, which renders as a raw id like `sr17018` next to properly named chips.
// That is what these check.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS, CATEGORIES, STRENGTHS, FEATURED_IDS, FEATURED_LIMIT, featuredProducts } from './products';
import type { Product } from './products';
import { RETIRED_PRODUCT_IDS } from './redirects';

describe('every product is reachable from the shop filters', () => {
  it('has a category label for every cat in use', () => {
    const labelled = new Set(CATEGORIES.map(c => c.id));
    const missing = [...new Set(PRODUCTS.map(p => p.cat))].filter(c => !labelled.has(c));
    expect(missing).toEqual([]);
  });

  it('has a strength label for every strength in use', () => {
    const missing = [...new Set(PRODUCTS.map(p => p.strength))].filter(s => !(s in STRENGTHS));
    expect(missing).toEqual([]);
  });

  it('does not offer a category with no products behind it', () => {
    // A chip that selects nothing is a dead end — the shop empties and reads as
    // "sold out". `all` is the exception; it is not a category.
    const empty = CATEGORIES
      .filter(c => c.id !== 'all')
      .filter(c => !PRODUCTS.some(p => p.cat === c.id))
      .map(c => c.id);
    expect(empty).toEqual([]);
  });

  it('🔴 no category + strength pair can empty the grid', () => {
    // The reported bug: 50 mg + Mitragynine matched nothing, so the shop went
    // blank — which a customer reads as "out of stock", not "bad filter
    // combination". /shop scopes the strength chips to the selected category,
    // so this replays that scoping and asserts every reachable pair has
    // products. If it ever fails, the shop can be emptied by two clicks again.
    for (const c of CATEGORIES) {
      const inCat = PRODUCTS.filter(p => c.id === 'all' || p.cat === c.id);
      const strengths = Object.keys(STRENGTHS).filter(id => inCat.some(p => p.strength === id));
      for (const s of strengths) {
        const n = inCat.filter(p => p.strength === s).length;
        expect(n, `${c.id} + ${s}`).toBeGreaterThan(0);
      }
    }
  });

  it('keeps Mitragynine a category rather than a strength', () => {
    // It is a compound, not a dose. As a strength chip it matched exactly one
    // product and could not combine with any other filter, which is what
    // produced the empty grid.
    expect(CATEGORIES.some(c => c.id === 'mit')).toBe(true);
    const shop = readFileSync(join(process.cwd(), 'src/app/shop/page.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    // The hardcoded array is what went stale; deriving is the fix.
    expect(shop).not.toMatch(/const STRENGTH_FILTERS\s*=/);
    expect(shop).toMatch(/strengthsPresent/);
  });

  it('files MGM-15 and SR17018 away from the 7OH tablets', () => {
    // Different compounds. Filing them under "7OH tablets" is the same
    // confusion redirects.ts refuses to make when it declines to send the
    // sr17018 slug to /product/orange-50 on the strength of the word "orange".
    const byId = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
    expect(byId['cherry-30'].cat).toBe('mgm');
    expect(byId['sr17018-orange-50'].cat).toBe('sr17018');
    expect(byId['powder-sr17018-99'].cat).toBe('sr17018');
  });
});

describe('Top Picks', () => {
  it('features only products that are switched on', () => {
    // 🔴 The home page filters the live catalogue by FEATURED_IDS, so a retired
    // id is silently dropped and the row renders three cards in a four-column
    // grid. That reads as a layout fault rather than a missing product, which
    // is why nobody spots it. `orange-50` was featured while switched off.
    const retired = FEATURED_IDS.filter(id => (RETIRED_PRODUCT_IDS as readonly string[]).includes(id));
    expect(retired).toEqual([]);
  });

  it('features four real products', () => {
    const ids = new Set(PRODUCTS.map(p => p.id));
    expect(FEATURED_IDS).toHaveLength(4);
    expect(FEATURED_IDS.filter(id => !ids.has(id))).toEqual([]);
  });
});

describe('Top Picks selection', () => {
  const mk = (id: string, featured?: boolean): Product =>
    ({ ...PRODUCTS[0], id, ...(featured === undefined ? {} : { featured }) });

  it('uses products.featured when the column exists', () => {
    const out = featuredProducts([mk('a', true), mk('b', false), mk('c', true)]);
    expect(out.map(p => p.id)).toEqual(['a', 'c']);
  });

  it('🔴 falls back to FEATURED_IDS only when the column is ABSENT', () => {
    // undefined means the migration has not run, so the built-in list stands in
    // and an unmigrated database still renders a sensible row. This is the
    // distinction that gets flattened by a stray Boolean() in dbToProduct —
    // which would empty Top Picks on every database without the column.
    const noColumn = PRODUCTS.map(p => { const q = { ...p }; delete q.featured; return q; });
    expect(featuredProducts(noColumn).map(p => p.id)).toEqual(FEATURED_IDS);
  });

  it('🔴 renders NOTHING when the column exists and nothing is picked', () => {
    // false is an answer: the owner unticked everything, so the section should
    // disappear rather than quietly falling back to a list they did not choose.
    // Same rule as dbFallback.ts — "answered with nothing" is not "could not
    // answer".
    expect(featuredProducts([mk('a', false), mk('b', false)])).toEqual([]);
  });

  it('caps the row rather than letting it become a second shop', () => {
    const many = Array.from({ length: 12 }, (_, i) => mk(`p${i}`, true));
    expect(featuredProducts(many)).toHaveLength(FEATURED_LIMIT);
  });

  it('keeps the fallback list in step with the migration seed', () => {
    // The migration seeds exactly these ids. If one list moves without the
    // other, a migrated and an unmigrated database show different products.
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/2026_09_product_featured.sql'), 'utf8');
    for (const id of FEATURED_IDS) expect(sql, id).toContain(`'${id}'`);
  });

  it('marks the same four in the static catalogue', () => {
    // getProducts() falls back to PRODUCTS during a Supabase outage, and that
    // path goes through featuredProducts() too — so the static rows have to
    // carry the flag or Top Picks empties during an outage.
    expect(PRODUCTS.filter(p => p.featured).map(p => p.id).sort())
      .toEqual([...FEATURED_IDS].sort());
  });
});

describe('dbToProduct preserves the featured column', () => {
  const src = readFileSync(join(process.cwd(), 'src/lib/productsServer.ts'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('reads it at all', () => {
    // The `unit` column was written by a migration and never read back here,
    // and every test passed — the static fallback carries `unit` inline, so
    // only production saw it. This mapping needs a guard per column.
    expect(src).toMatch(/featured:/);
  });

  it('🔴 does not flatten undefined to false', () => {
    // `Boolean(r.featured)` typechecks, reads fine, and empties Top Picks on
    // every database that has not run 2026_09_product_featured.sql — because
    // "column absent" would become "nothing is featured" and the fallback would
    // never fire. Mutation-checked: no other test in the suite catches it.
    expect(src).toMatch(/r\.featured === undefined/);
    expect(src).not.toMatch(/featured:\s*Boolean\(r\.featured\),/);
  });
});
