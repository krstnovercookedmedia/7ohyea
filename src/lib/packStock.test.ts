// Per-pack-size out of stock.
//
// The owner asked to "mark product/pack sizes out of stock" (2026-09-12).
// Whole-product out of stock already worked two ways; neither could say "the
// 10-pack is gone but the 5-pack is fine", which is the ordinary case when one
// size runs out first.
//
// Every failure mode here is SILENT, which is why this file is long for a
// feature that is one array column:
//   * a dropped column puts every marked size back on sale, with the tile
//     rendering normally and the order pricing normally;
//   * a marked size that the picker still lets through is a 400 at the till;
//   * a marked size the SERVER still prices is a sale of something there is
//     none of;
//   * a preselected sold-out size is a product page whose Add to cart is
//     disabled the moment it loads, on a product that is perfectly buyable.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanSoldOutPacks, packSoldOut, allPacksSoldOut } from './packStock';
import {
  PRODUCTS, packTiersFor, smallestPackFor, productAvailable, packPrice,
  type Product,
} from './products';
import { partitionAvailable } from './cartPrune';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
// 🔑 SQL comments, not JS ones. The migration's own prose quotes the broken
// `check (...)` it was rewritten away from, so a raw-text assertion reads the
// explanation as the bug — the trap this repo has now hit five times.
const noComments = (s: string) => s.replace(/^\s*--.*$/gm, '');
const base = (over: Partial<Product> = {}): Product =>
  ({ ...PRODUCTS[0], ...over } as Product);

describe('cleanSoldOutPacks', () => {
  it('takes a list of whole quantities', () => {
    expect(cleanSoldOutPacks([10, 100])).toEqual([10, 100]);
  });

  it('sorts and dedupes, so a no-op edit is not a change', () => {
    // The admin writes the whole list back on every save. Unsorted, ticking a
    // box and unticking it would produce a different array from the one stored.
    expect(cleanSoldOutPacks([200, 10, 200, 10])).toEqual([10, 200]);
  });

  it('reads numeric strings, because JSON from a form is text', () => {
    expect(cleanSoldOutPacks(['10', '200'])).toEqual([10, 200]);
  });

  it('🔴 drops anything that is not a quantity, and FAILS OPEN', () => {
    // The permissive direction on purpose. A malformed entry that took a size
    // OFF the shelf would be lost revenue nobody could trace back to here; a
    // size wrongly left on sale shows up the first time someone orders it.
    expect(cleanSoldOutPacks([0, -5, 1.5, 1001, 'x', null, undefined, {}, NaN]))
      .toEqual([]);
    expect(cleanSoldOutPacks([10, 'x', 0, 100])).toEqual([10, 100]);
  });

  it('a non-array is nothing marked, not a throw', () => {
    // The column can be null on a database that has not run the migration, and
    // `dbToProduct` hands whatever the row held straight in.
    for (const v of [null, undefined, 'all', 42, {}]) {
      expect(cleanSoldOutPacks(v), String(v)).toEqual([]);
    }
  });

  it('1000 is in and 1001 is out, matching cleanPackPrices', () => {
    // Same bound as the ladder, so no quantity can be priced but unmarkable.
    expect(cleanSoldOutPacks([1, 1000])).toEqual([1, 1000]);
    expect(cleanSoldOutPacks([1001])).toEqual([]);
  });
});

describe('packSoldOut', () => {
  const p = { soldOutPacks: [10, 100] };

  it('answers for a marked and an unmarked size', () => {
    expect(packSoldOut(p, 10)).toBe(true);
    expect(packSoldOut(p, 5)).toBe(false);
  });

  it('🔴 a line with no pack is a SINGLE, not "nothing"', () => {
    // `addItem` defaults pack to 1 and `priceOrder` destructures `pack = 1`, so
    // a line that omits the field is a single unit. Answering false for
    // undefined would let a sold-out single through on the one line shape that
    // leaves the field off.
    expect(packSoldOut({ soldOutPacks: [1] }, undefined)).toBe(true);
    expect(packSoldOut({ soldOutPacks: [1] }, null)).toBe(true);
    expect(packSoldOut({ soldOutPacks: [10] }, undefined)).toBe(false);
  });

  it('a product with no marks sells everything', () => {
    for (const v of [undefined, null, []]) {
      expect(packSoldOut({ soldOutPacks: v }, 10), String(v)).toBe(false);
    }
  });

  it('a missing product is not "sold out"', () => {
    // partitionAvailable already removes a line whose product is gone, and
    // reporting that as sold out here would make the two reasons indistinguishable.
    expect(packSoldOut(null, 10)).toBe(false);
    expect(packSoldOut(undefined, 10)).toBe(false);
  });
});

describe('allPacksSoldOut', () => {
  it('true only when every quantity is marked', () => {
    expect(allPacksSoldOut({ soldOutPacks: [1, 5] }, [1, 5])).toBe(true);
    expect(allPacksSoldOut({ soldOutPacks: [1] }, [1, 5])).toBe(false);
  });

  it('🔴 no tiers is NOT everything sold out', () => {
    // A product with no tiers is one that is not sold in packs. Reporting it
    // unavailable would take every single-unit product off the shelf at once.
    expect(allPacksSoldOut({ soldOutPacks: [1] }, [])).toBe(false);
  });
});

describe('packTiersFor marks rather than hides', () => {
  const p = base({ packPrices: { 1: 6, 10: 55, 100: 500 }, soldOutPacks: [10] });

  it('🔴 a sold-out tier is still RETURNED', () => {
    // Filtering it out would read as the size having been discontinued — a
    // returning customer looking for the size they always buy concludes the
    // store stopped selling it. Greyed in place, it reads as temporary.
    expect(packTiersFor(p).map(t => t.qty)).toEqual([1, 10, 100]);
  });

  it('and carries the flag the picker greys it with', () => {
    expect(packTiersFor(p).map(t => t.soldOut)).toEqual([false, true, false]);
  });

  it('a product with no ladder keeps the built-in labels', () => {
    // packTiersFor now maps rather than returning PACK_TIERS by reference, so
    // this pins that the fallback labels survived that change.
    const t = packTiersFor(base({ packPrices: null, unit: null }));
    expect(t.map(x => x.qty)).toEqual([1, 3, 5, 10, 20, 30, 50, 100, 200]);
    expect(t[0].label).toBe('Single');
    expect(t[3].label).toBe('10-pack');
  });

  it('a sold-out size still has its real price', () => {
    // Nothing about the ladder changes — putting the size back on sale is one
    // tick, not retyping a price.
    expect(packPrice(p, 10)).toBe(55);
  });
});

describe('smallestPackFor skips what cannot be bought', () => {
  it('🔴 preselects the smallest SELLABLE size', () => {
    // Preselecting a sold-out tier loads the product page with Add to cart
    // already disabled, on a product that is buyable one tile along.
    const p = base({ packPrices: { 1: 6, 10: 55, 100: 500 }, soldOutPacks: [1] });
    expect(smallestPackFor(p)).toBe(10);
  });

  it('skips a run of them', () => {
    const p = base({ packPrices: { 1: 6, 10: 55, 100: 500 }, soldOutPacks: [1, 10] });
    expect(smallestPackFor(p)).toBe(100);
  });

  it('falls back to the first tier when everything is marked', () => {
    // The picker still needs a selection to render. productAvailable() is what
    // disables Add to cart; returning a quantity the product does not sell
    // would be worse than returning one it cannot currently ship.
    const p = base({ packPrices: { 5: 30, 10: 55 }, soldOutPacks: [5, 10] });
    expect(smallestPackFor(p)).toBe(5);
  });

  it('is unchanged for every real product, none of which is marked', () => {
    for (const p of PRODUCTS) {
      expect(smallestPackFor(p), p.id).toBe(packTiersFor(p)[0].qty);
    }
  });
});

describe('productAvailable', () => {
  it('tracked stock at zero is out, regardless of packs', () => {
    expect(productAvailable(base({ stock: 0 }))).toBe(false);
  });

  it('untracked stock is in', () => {
    expect(productAvailable(base({ stock: undefined }))).toBe(true);
    expect(productAvailable(base({ stock: null as unknown as number }))).toBe(true);
  });

  it('one sellable size is enough', () => {
    expect(productAvailable(base({ packPrices: { 5: 30, 10: 55 }, soldOutPacks: [5] }))).toBe(true);
  });

  it('🔴 every size marked means the product is out', () => {
    expect(productAvailable(base({ packPrices: { 5: 30, 10: 55 }, soldOutPacks: [5, 10] }))).toBe(false);
  });

  it('a product not sold in packs is judged on the single unit', () => {
    // Otherwise marking `1` on a non-pack product would do nothing at all.
    const single = base({ cat: 'mit', packPrices: null, soldOutPacks: [1] });
    expect(productAvailable(single)).toBe(false);
    expect(productAvailable(base({ cat: 'mit', packPrices: null, soldOutPacks: [10] }))).toBe(true);
  });

  it('every shipped product is available', () => {
    for (const p of PRODUCTS) {
      if (p.stock === 0) continue; // powder-7oh-83 is deliberately out
      expect(productAvailable(p), p.id).toBe(true);
    }
  });
});

describe('the cart drops a line whose size went off sale', () => {
  const catalog = [{ id: 'a', soldOutPacks: [10] }, { id: 'b' }];

  it('keeps a sellable size and removes the marked one', () => {
    const { kept, removed } = partitionAvailable(
      [{ id: 'a', pack: 5 }, { id: 'a', pack: 10 }], catalog,
    );
    expect(kept).toEqual([{ id: 'a', pack: 5 }]);
    expect(removed).toEqual([{ id: 'a', pack: 10 }]);
  });

  it('still removes a line whose product left the catalogue', () => {
    // The original reason, unchanged by the second one.
    const { kept, removed } = partitionAvailable([{ id: 'gone', pack: 1 }], catalog);
    expect(kept).toEqual([]);
    expect(removed).toHaveLength(1);
  });

  it('a line with no pack is judged as a single', () => {
    const { removed } = partitionAvailable([{ id: 'a' }], [{ id: 'a', soldOutPacks: [1] }]);
    expect(removed).toHaveLength(1);
  });
});

describe('the source rules that keep this honest', () => {
  it('🔴 dbToProduct reads sold_out_packs', () => {
    // Third column in that mapping whose absence would be silent, after `unit`
    // and `sale_percent`. Dropped, every marked size goes back on sale and the
    // static fallback carries the field inline, so no other test would notice.
    expect(src('src/lib/productsServer.ts')).toMatch(/soldOutPacks:\s*cleanSoldOutPacks\(r\.sold_out_packs\)/);
  });

  it('🔴 priceOrder refuses a sold-out pack, before reserveStock', () => {
    // `pack` is bounded by the order schema at 1-1000 and never matched against
    // the tier list, so greying a tile is a hint to a browser and this is the
    // rule. The refusal must also sit before the subtotal line, or the order is
    // priced from a size it is about to refuse.
    //
    // ⚠️ Anchored on the pack-price CALL, not on `subtotal += packPrice`. That
    // one line became two on 2026-09-17, when product-scoped discount codes
    // needed each line's amount kept as well as summed, and the old pattern
    // then matched nothing and returned -1 — which passed the "greater than"
    // test backwards and failed for the right reason by luck. Narrowed to the
    // thing that actually prices a line, which cannot be renamed away.
    const s = src('src/lib/checkout.ts');
    const refuse = s.indexOf('packSoldOut(p, pack)');
    const price = s.indexOf('packPrice(p, pack) * qty');
    expect(refuse, 'the sold-out refusal is gone').toBeGreaterThan(-1);
    expect(price, 'nothing prices a line any more').toBeGreaterThan(-1);
    expect(price).toBeGreaterThan(refuse);
  });

  it('🔴 packStock.ts stays import-free', () => {
    // Read by the product page, the pack picker, ProductCard and the cart store
    // — all client components. Same rule as shippingRates.ts and fx.ts.
    expect(src('src/lib/packStock.ts')).not.toMatch(/^\s*import\s/m);
  });

  it('🔴 there is ONE inStock rule, imported by both call sites', () => {
    // It was the same expression written out twice. That is the shape that
    // produced the trackingUrl bug: the grid and the product page disagreeing
    // about whether something is for sale, with nothing to catch it.
    for (const f of ['src/components/ProductCard.tsx', 'src/app/product/[id]/page.tsx']) {
      expect(src(f), f).toMatch(/const inStock = productAvailable\(p\)/);
      expect(src(f), f).not.toMatch(/p\.stock === undefined \|\| p\.stock === null/);
    }
  });

  it('the pack tile is really disabled, not just faded', () => {
    // A colour change is invisible to the keyboard and to a screen reader, and
    // a tile that still takes a click selects a size checkout will refuse.
    expect(src('src/app/product/[id]/page.tsx')).toMatch(/disabled=\{t\.soldOut\}/);
  });

  it('the migration adds the column without seeding a mark', () => {
    const m = src('supabase/migrations/2026_09_product_sold_out_packs.sql');
    expect(m).toMatch(/add column if not exists sold_out_packs integer\[\]/);
    expect(m).toMatch(/default '\{\}'::integer\[\]/);
    // Seeding would take a size off the shelf nobody asked to remove, and it
    // would be invisible — the tile just greys out.
    expect(m).not.toMatch(/^\s*update\s+public\.products\s+set\s+sold_out_packs/im);
  });

  it('🔴 the range rule is a TRIGGER — a CHECK constraint cannot hold a subquery', () => {
    // The first version of this migration wrote the rule as
    //   check (... not exists (select 1 from unnest(sold_out_packs) ...))
    // and Postgres refused it outright with `0A000: cannot use subquery in
    // check constraint`. "Every element of this array is in range" has no
    // subquery-free spelling — `unnest` is set-returning, so every way of
    // aggregating over the elements is a subquery once written down.
    //
    // It is a planner-time refusal, so it failed on contact with the real
    // database and NOTHING applied: the whole DO block aborts inside the
    // transaction, taking the ALTER above it with it. This test exists so the
    // next person to tidy the trigger away re-learns it from the build instead.
    const m = noComments(src('supabase/migrations/2026_09_product_sold_out_packs.sql'));
    expect(m).toMatch(/create trigger products_sold_out_packs_guard/);
    expect(m).toMatch(/before insert or update of sold_out_packs on public\.products/);
    // The rule has to cover both ends of the range and both write paths.
    expect(m).toMatch(/q < 1 or q > 1000/);
    // No `check (...)` carrying a subquery may come back.
    expect(m).not.toMatch(/add constraint \S+ *\n?\s*check\s*\(/i);
    // And the function is revoked from BOTH halves, per the RPC-grants rule:
    // revoking from PUBLIC alone leaves Supabase's own `anon=X/` grant behind.
    expect(m).toMatch(/revoke execute on function public\.products_sold_out_packs_guard\(\) from public/);
    expect(m).toMatch(/from anon, authenticated/);
  });
});
