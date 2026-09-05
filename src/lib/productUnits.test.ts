import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  PRODUCTS, packPrice, packTierLabel, packTiersFor, smallestPackFor,
  cleanPackPrices, productSupportsPacks, cleanUnit, type Product,
} from './products';

// The powders are sold by weight, and the quantity that reaches the cart, the
// stock reservation and the order row is an integer count of TENTHS OF A GRAM.
// Getting the scale wrong does not throw — it silently sells 10x the amount, or
// charges a tenth of the price. `packPrice()` has form here: it once charged for
// one tablet and shipped 999.

const powders = PRODUCTS.filter(p => p.unit);
const tablets = PRODUCTS.filter(p => !p.unit);

describe('the unit scale itself', () => {
  it('every powder is keyed in tenths of a gram', () => {
    expect(powders.length).toBeGreaterThan(0);
    for (const p of powders) {
      expect(p.unit!.per, `${p.id}`).toBe(10);
      expect(p.unit!.label, `${p.id}`).toBe('g');
    }
  });

  it('every powder ladder key survives cleanPackPrices', () => {
    // The whole reason for the scale. A key of 0.5 would be dropped silently and
    // that size would vanish from the picker with nothing to say why.
    for (const p of powders) {
      const raw = Object.keys(p.packPrices ?? {}).length;
      const kept = Object.keys(cleanPackPrices(p.packPrices) ?? {}).length;
      expect(kept, `${p.id} lost ladder entries`).toBe(raw);
      expect(kept).toBeGreaterThan(1);
    }
  });

  it('keeps every quantity within the order schema bound', () => {
    // `pack` is capped at 1000 by the order schema and by cleanPackPrices. The
    // 50 g size is 500, so there is headroom — but a 200 g size would silently
    // be dropped, which is worth failing on rather than discovering in the cart.
    for (const p of powders) {
      for (const k of Object.keys(p.packPrices ?? {})) {
        expect(Number(k), `${p.id} tier ${k}`).toBeLessThanOrEqual(1000);
        expect(Number.isInteger(Number(k)), `${p.id} tier ${k} is not whole`).toBe(true);
      }
    }
  });
});

describe('packTierLabel', () => {
  it('reads a powder quantity as weight, not as a pack count', () => {
    const g = { label: 'g', per: 10 };
    expect(packTierLabel(1, g)).toBe('0.1 g');
    expect(packTierLabel(5, g)).toBe('0.5 g');
    expect(packTierLabel(10, g)).toBe('1 g');      // not "1.0 g"
    expect(packTierLabel(100, g)).toBe('10 g');
    expect(packTierLabel(500, g)).toBe('50 g');
  });

  it('leaves tablets exactly as they were', () => {
    expect(packTierLabel(1)).toBe('Single');
    expect(packTierLabel(3)).toBe('3-pack');
    expect(packTierLabel(200)).toBe('200-pack');
  });

  it('ignores a nonsense unit rather than dividing by zero', () => {
    // `unit` can arrive from a database row, so it is not trusted.
    expect(packTierLabel(5, { label: 'g', per: 0 })).toBe('5-pack');
    expect(packTierLabel(5, { label: 'g', per: NaN })).toBe('5-pack');
    expect(packTierLabel(5, null)).toBe('5-pack');
  });
});

describe('smallestPackFor', () => {
  it('is the smallest size actually offered, not 1', () => {
    // 🔴 The bug this exists to prevent: a picker defaulting to 1 on a powder
    // whose ladder starts at 5 selects a quantity with no tier button, and
    // packPrice() then falls through to qty x price and quotes a figure nothing
    // on screen matches.
    const p81 = PRODUCTS.find(p => p.id === 'powder-7oh-81')!;
    expect(smallestPackFor(p81)).toBe(5);           // 0.5 g
    const p65 = PRODUCTS.find(p => p.id === 'powder-7oh-fullspectrum-65')!;
    expect(smallestPackFor(p65)).toBe(1);           // has a 0.1 g sample
  });

  it('is 1 for every tablet, so nothing about them changes', () => {
    for (const p of tablets) {
      if (!productSupportsPacks(p)) continue;
      expect(smallestPackFor(p), `${p.id}`).toBe(1);
    }
  });

  it('always names a quantity that has a real price', () => {
    // The property that matters: whatever a picker preselects must be buyable.
    for (const p of PRODUCTS) {
      const q = smallestPackFor(p);
      const tiers = packTiersFor(p).map(t => t.qty);
      expect(tiers, `${p.id} preselects ${q}, which is not an offered tier`).toContain(q);
    }
  });
});

describe('powder pricing matches the old catalogue exactly', () => {
  // Spot-checked against the Wix export rather than recomputed, because the
  // ladders are hand-set per band and a percentage table reproduces none of them.
  const cases: [string, number, number][] = [
    ['powder-7oh-81', 5, 50],      ['powder-7oh-81', 100, 850],
    ['powder-7oh-93', 5, 65],      ['powder-7oh-93', 100, 1050],
    ['powder-mit-fullspectrum-43', 5, 6.75],
    ['powder-mit-fullspectrum-43', 500, 420],   // 50 g, the largest size sold
    ['powder-sr17018-99', 10, 93],
    ['powder-7oh-fullspectrum-65', 1, 9],       // the 0.1 g sample
  ];
  for (const [id, qty, expected] of cases) {
    it(`${id} @ ${qty} tenths = $${expected}`, () => {
      const p = PRODUCTS.find(x => x.id === id)!;
      expect(packPrice(p, qty)).toBe(expected);
    });
  }

  it('🔴 never charges less than the smallest size scaled up', () => {
    // The shape of the old undercharge bug: an unlisted quantity must not be
    // cheaper per unit than a listed one. packPrice() falls back to qty x price,
    // so `price` has to be the per-tenth rate at the LEAST discounted size.
    for (const p of powders) {
      const tiers = packTiersFor(p);
      const smallest = tiers[0];
      const perUnitAtSmallest = packPrice(p, smallest.qty) / smallest.qty;
      // An unlisted quantity, priced by the fallback.
      const odd = smallest.qty + 1;
      if (tiers.some(t => t.qty === odd)) continue;
      expect(packPrice(p, odd), `${p.id} undercharges at ${odd}`)
        .toBeGreaterThanOrEqual(perUnitAtSmallest * odd - 0.011);
    }
  });

  it('gets cheaper per gram as the size goes up, never dearer', () => {
    // A ladder that inverts would charge more for buying more, which is a
    // transcription error rather than a pricing decision.
    for (const p of powders) {
      const tiers = packTiersFor(p);
      let prev = Infinity;
      for (const t of tiers) {
        const per = packPrice(p, t.qty) / t.qty;
        expect(per, `${p.id} at ${t.label} costs more per gram than the size below`)
          .toBeLessThanOrEqual(prev + 1e-9);
        prev = per;
      }
    }
  });
});

describe('the tablets are untouched', () => {
  it('still price exactly as before', () => {
    // ⚠️ TABLETS CARRY NO LADDER IN THIS FILE, on purpose — the ladders live in
    // the database (2026_08_pack_prices.sql) because /api/products serves rows
    // whenever it can reach them, so a price here would not be the price
    // charged. The fallback is therefore qty x price, which OVERcharges against
    // the real ladder and can never undercharge. That is the accepted trade:
    // the file is an outage stand-in, not a price list.
    const grape = PRODUCTS.find(p => p.id === 'grape-15')!;
    expect(grape.packPrices).toBeUndefined();
    expect(packPrice(grape, 1)).toBe(3);
    expect(packPrice(grape, 200)).toBe(200 * 3);
    const bc = PRODUCTS.find(p => p.id === 'berry-cherry-15')!;
    expect(packPrice(bc, 1)).toBe(bc.price);
  });

  it('🔴 but POWDERS do carry theirs, and have to', () => {
    // The asymmetry is deliberate. Without a ladder, packTiersFor() falls back
    // to PACK_TIERS — 1, 3, 5, 10 … — which as tenths of a gram would offer
    // "0.1 g, 0.3 g, 0.5 g" at tablet prices, and smallestPackFor() would return
    // a quantity the product is not sold in. A tablet degrades to a dearer
    // price; a powder without its ladder degrades to nonsense.
    for (const p of powders) {
      expect(p.packPrices, `${p.id} must carry its ladder in the fallback`).toBeTruthy();
    }
  });

  it('still label as packs', () => {
    const grape = PRODUCTS.find(p => p.id === 'grape-15')!;
    expect(packTiersFor(grape)[0].label).toBe('Single');
  });
});

describe('catalogue integrity', () => {
  it('has no duplicate ids', () => {
    const ids = PRODUCTS.map(p => p.id);
    expect(new Set(ids).size, `duplicate id in PRODUCTS: ${ids.join(', ')}`).toBe(ids.length);
  });

  it('keeps SR17018 out of the 7OH and mitragynine categories', () => {
    // Filing it under either would put a visitor on the wrong chemical, which is
    // the same care redirects.ts takes with the "orange" slug.
    for (const p of PRODUCTS.filter(x => /sr17018/i.test(x.id) || /SR17018/.test(x.name))) {
      expect(p.cat, `${p.id}`).toBe('sr17018');
    }
  });

  it('marks the out-of-stock powder as such rather than selling it', () => {
    // Its own Wix description reads "*Out of stock*", so listing it as available
    // would take money for something that cannot ship.
    const p83 = PRODUCTS.find(p => p.id === 'powder-7oh-83')!;
    expect(p83.stock).toBe(0);
  });

  it('gives every product a price above zero', () => {
    for (const p of PRODUCTS) expect(p.price, `${p.id}`).toBeGreaterThan(0);
  });
});

describe('product images point at files that exist', () => {
  it('🔴 every local img path resolves on disk', () => {
    // Caught a real bug: five newly added products referenced /products/*.webp
    // files the repo does not ship — grape-15.webp among them — which renders a
    // broken image on the product page and the shop grid. Nothing type-checks a
    // string against the filesystem, so it is checked here.
    //
    // Absent `img` is fine and is the right answer when there is no photograph:
    // ProductCard guards on `p.img &&` and the gallery filters falsy entries, so
    // the placeholder tile shows. A path to a missing file does not degrade —
    // it 404s.
    const missing = PRODUCTS
      .filter(p => p.img?.startsWith('/'))
      .filter(p => !existsSync(path.join(process.cwd(), 'public', p.img!)))
      .map(p => `${p.id} -> ${p.img}`);
    expect(missing, `img paths with no file:\n${missing.join('\n')}`).toEqual([]);
  });

  it('never borrows another product\'s photograph', () => {
    // An earlier draft pointed the SR17018 tablet at the 7OH Orange tablet's
    // picture and Mixed Berry at Ice Berry's. A missing photo says "no photo";
    // a borrowed one asserts something false, and for SR17018 it is the same
    // compound confusion redirects.ts refuses to make.
    const byImg = new Map<string, string[]>();
    for (const p of PRODUCTS) {
      if (!p.img) continue;
      byImg.set(p.img, [...(byImg.get(p.img) ?? []), p.id]);
    }
    const shared = [...byImg.entries()].filter(([, ids]) => ids.length > 1)
      .map(([img, ids]) => `${img} used by ${ids.join(', ')}`);
    expect(shared, `products sharing one photograph:\n${shared.join('\n')}`).toEqual([]);
  });
});

describe('a database row keeps its unit', () => {
  it('🔴 dbToProduct maps every field the storefront needs', () => {
    // The bug this exists for: `unit` was written to the database by the
    // migration and then silently dropped on the way out, because
    // productsServer.ts never read the column. Every test still passed — they
    // exercise the static PRODUCTS fallback, which carries `unit` inline — so
    // the powders would have rendered as "5-pack" in production and nowhere
    // else. Asserted on the source because dbToProduct needs a live client.
    const src = readFileSync(path.join(process.cwd(), 'src', 'lib', 'productsServer.ts'), 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const col of ['r.pack_prices', 'r.unit', 'r.stock', 'r.gallery', 'r.use_note']) {
      expect(code, `productsServer.ts never reads ${col}`).toContain(col);
    }
  });

  it('cleanUnit refuses anything that would break the label maths', () => {
    expect(cleanUnit({ label: 'g', per: 10 })).toEqual({ label: 'g', per: 10 });
    // packTierLabel divides by `per`, so zero, negative and missing all have to
    // fall back to pack labelling rather than yield Infinity or NaN on screen.
    for (const bad of [null, undefined, 'g', [], { label: 'g' }, { label: 'g', per: 0 },
                       { label: 'g', per: -1 }, { label: '', per: 10 }, { label: 'g', per: 'x' }]) {
      expect(cleanUnit(bad), JSON.stringify(bad)).toBeUndefined();
    }
  });

  it('the migration writes the column the mapping reads', () => {
    // Both halves have to agree, and they are in different languages in
    // different files — the SQL said `use` where the column is `use_note`,
    // which is exactly this class of mismatch and only showed up on Run.
    const sql = readFileSync(path.join(process.cwd(), 'supabase', 'migrations',
      '2026_09_products_from_wix_powders.sql'), 'utf8');
    expect(sql).toContain('unit');
    expect(sql).toContain('use_note');
    expect(sql).not.toMatch(/\buse,\s/);
  });
});
