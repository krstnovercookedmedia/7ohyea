// Percentage sales — "punch in 15% and every pack price changes".
//
// 🔴 Everything here guards money. A sale is applied at read time by
// packPrice(), which is the same function checkout recomputes every order
// from, so a bug in it is not a display fault — it is the wrong amount taken
// from a customer, on every pack size of the product at once.
//
// The properties that matter, in order:
//   1. a sale can only ever LOWER a price;
//   2. no sale, an absent column and a junk value are all "full price";
//   3. a sale is reversible, exactly, because nothing is rewritten;
//   4. nothing can take more than MAX_SALE_PCT off;
//   5. the price shown is the price charged, to the cent.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PRODUCTS, MAX_SALE_PCT,
  salePercentFor, applySale, unitPrice, unitCompareAt,
  packPrice, packListPrice, packCompareAt, packSavingPct,
  validateSalePercent, parseSalePercent, packTiersFor,
} from './products';
import type { Product } from './products';

const base = PRODUCTS.find(p => p.id === 'powder-7oh-81') ?? PRODUCTS[0];
const withSale = (pct: number | undefined | null, over: Partial<Product> = {}): Product =>
  ({ ...base, ...over, salePercent: pct as number | undefined });

describe('salePercentFor', () => {
  it('reads a plain percentage', () => {
    expect(salePercentFor({ salePercent: 15 })).toBe(15);
    expect(salePercentFor({ salePercent: 12.5 })).toBe(12.5);
  });

  it('treats absent, null, zero and negative as no sale', () => {
    // 🔴 All four have to land on 0, which charges full price. The column does
    // not exist on an unmigrated database, and `Number(undefined)` is NaN — so
    // a missing check here is not "no discount", it is NaN propagating into
    // every price on the storefront.
    expect(salePercentFor({})).toBe(0);
    expect(salePercentFor({ salePercent: null })).toBe(0);
    expect(salePercentFor({ salePercent: 0 })).toBe(0);
    expect(salePercentFor({ salePercent: -20 })).toBe(0);
  });

  it('🔴 clamps at MAX_SALE_PCT rather than trusting the row', () => {
    // A 100% sale ships the product for nothing, and it is exactly what a
    // pasted or fat-fingered value looks like. The database has a matching
    // CHECK, but a value can reach this function from the static catalogue too.
    expect(salePercentFor({ salePercent: 100 })).toBe(MAX_SALE_PCT);
    expect(salePercentFor({ salePercent: 9999 })).toBe(MAX_SALE_PCT);
  });

  it('never returns NaN, whatever the row holds', () => {
    for (const junk of [NaN, Infinity, -Infinity, 'fifteen', '15%', {}, []]) {
      const out = salePercentFor({ salePercent: junk as unknown as number });
      expect(Number.isFinite(out), String(junk)).toBe(true);
      expect(out).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('applySale', () => {
  it('takes the percentage off, to the cent', () => {
    expect(applySale(65, 15)).toBe(55.25);
    expect(applySale(3.5, 15)).toBe(2.98); // 2.975 rounds up
    expect(applySale(100, 12.5)).toBe(87.5);
  });

  it('returns the amount unchanged when there is no sale', () => {
    expect(applySale(65, 0)).toBe(65);
    expect(applySale(65, -5)).toBe(65);
    expect(applySale(65, NaN)).toBe(65);
  });

  it('🔴 can never return more than it was given', () => {
    // The single property that matters most: a "sale" that raises a price is a
    // customer overcharged under a discount badge.
    for (const amount of [0.01, 3.5, 12, 65, 1050, 2800]) {
      for (const pct of [0, 0.1, 1, 15, 50, 90, 100, 250, -30, NaN]) {
        expect(applySale(amount, pct), `${amount} @ ${pct}%`).toBeLessThanOrEqual(amount);
      }
    }
  });

  it('never goes below zero, even at the cap', () => {
    expect(applySale(1, MAX_SALE_PCT)).toBeGreaterThan(0);
    expect(applySale(0, 15)).toBe(0);
    expect(applySale(-5, 15)).toBe(0);
  });
});

describe('packPrice with a sale', () => {
  it('discounts every tier of the ladder', () => {
    const p = withSale(15);
    for (const t of packTiersFor(p)) {
      const list = packListPrice(p, t.qty);
      expect(packPrice(p, t.qty), `${t.qty}`).toBe(Math.round(list * 0.85 * 100) / 100);
    }
  });

  it('🔴 leaves the stored ladder untouched, so the sale is reversible', () => {
    // This is the whole reason the percentage is stored instead of the ladder
    // being multiplied and saved back. Ending a sale must restore every price
    // to the cent — a rewrite-then-divide lands a cent out on about half the
    // tiers, with no original left to compare against.
    const off = withSale(0);
    const on = withSale(15);
    expect(on.packPrices).toEqual(off.packPrices);
    for (const t of packTiersFor(off)) {
      expect(packPrice(off, t.qty), `${t.qty}`).toBe(packListPrice(on, t.qty));
    }
  });

  it('🔴 is never higher than the same product with no sale', () => {
    for (const p of PRODUCTS) {
      for (const pct of [0, 5, 15, 33.3, 90]) {
        for (const t of packTiersFor(p)) {
          const sale = packPrice({ ...p, salePercent: pct }, t.qty);
          expect(sale, `${p.id} ${t.qty} @ ${pct}%`).toBeLessThanOrEqual(packListPrice(p, t.qty));
        }
      }
    }
  });

  it('discounts a quantity that is not an offered tier too', () => {
    // packPrice falls back to qty x price for an unknown pack, and that path
    // is reachable from a crafted order body — it must not become the way to
    // buy at full price during a sale, nor the way to dodge the cap.
    const p = withSale(15, { packPrices: { '5': 65 } });
    expect(packPrice(p, 7)).toBe(applySale(packListPrice(p, 7), 15));
  });

  it('rounds once on the pack total, not per unit', () => {
    // Per unit, a 100-pack rounds a hundred times and drifts from the figure
    // on the tile. The page and the invoice have to agree exactly.
    const p = withSale(15, { price: 3.33, packPrices: null });
    expect(packPrice(p, 100)).toBe(applySale(333, 15));
    expect(packPrice(p, 100)).not.toBe(applySale(3.33, 15) * 100);
  });
});

describe('the "was" price during a sale', () => {
  it('shows the regular ladder price as the strikethrough', () => {
    const p = withSale(15, { compareAt: undefined, packCompareAt: null });
    const qty = packTiersFor(p)[0].qty;
    expect(packCompareAt(p, qty)).toBe(packListPrice(p, qty));
    expect(packSavingPct(p, qty)).toBe(15);
  });

  it('shows nothing when there is no sale and no compare-at', () => {
    const p = withSale(0, { compareAt: undefined, packCompareAt: null });
    expect(packCompareAt(p, packTiersFor(p)[0].qty)).toBeUndefined();
  });

  it('🔴 keeps the higher of the compare-at and the regular price', () => {
    // A $3.50 tablet already marked to $3.00, then put on 15%: the customer
    // pays $2.55 and the honest "was" is $3.50, a price this store really did
    // advertise. Taking the lower of the two would understate the saving;
    // inventing a higher one would be a false discount claim.
    const p: Product = { ...base, price: 3, compareAt: 3.5, packPrices: null, packCompareAt: null, salePercent: 15 };
    expect(unitPrice(p)).toBe(2.55);
    expect(unitCompareAt(p)).toBe(3.5);
  });

  it('🔴 takes the HIGHER of the pack compare-at and the regular ladder', () => {
    // Mutation-checked: swapping Math.max for Math.min in packCompareAt passed
    // every other test in this file, because both candidates sit above the sale
    // price and the assertions only checked that *a* strikethrough appeared.
    // A $70 pack marked to $65 and then put on 15% was really $70; showing $65
    // understates the saving on exactly the products that have been marked down
    // twice.
    const p: Product = {
      ...base, price: 13, salePercent: 15,
      packPrices: { '5': 65 }, packCompareAt: { '5': 70 },
    };
    expect(packPrice(p, 5)).toBe(55.25);
    expect(packCompareAt(p, 5)).toBe(70);
  });

  it('never shows a "was" at or below what is charged', () => {
    // A strikethrough that is not a saving is a false claim, and at a tiny sale
    // on a cheap product the two round to the same cent.
    const p: Product = { ...base, price: 0.05, compareAt: undefined, packPrices: null, packCompareAt: null, salePercent: 0.1 };
    expect(unitCompareAt(p)).toBeUndefined();
    expect(packCompareAt(p, 1)).toBeUndefined();
  });
});

describe('validateSalePercent', () => {
  it('accepts blank as "no sale"', () => {
    expect(validateSalePercent('')).toBeNull();
    expect(validateSalePercent('   ')).toBeNull();
    expect(parseSalePercent('')).toBe(0);
  });

  it('accepts a whole or one-decimal percentage', () => {
    expect(validateSalePercent('15')).toBeNull();
    expect(validateSalePercent('12.5')).toBeNull();
    expect(parseSalePercent('12.5')).toBe(12.5);
  });

  it('🔴 refuses anything parseFloat would silently truncate', () => {
    // parseFloat('1.5x') is 1.5 and parseFloat('15abc') is 15 — it reads a
    // leading number and discards the rest. That is exactly how `2%` reached
    // loyalty_earn_rate and had the store paying a 100% return with nothing on
    // screen saying so. Here it would misprice a whole product.
    expect(validateSalePercent('1.5x')).toBeTruthy();
    expect(validateSalePercent('15abc')).toBeTruthy();
    expect(validateSalePercent('fifteen')).toBeTruthy();
    for (const bad of ['1.5x', '15abc', 'fifteen']) {
      expect(parseSalePercent(bad), bad).toBe(0);
    }
  });

  it('🔴 refuses the spellings Number() accepts and a person never means', () => {
    // This is what the regex is actually for, and mutation-checking found it:
    // trailing junk is caught by `Number()` a line later regardless, so the
    // regex earns its place on the OTHER numeric literals JavaScript honours.
    // `Number('0x10')` is 16 and `Number('1e1')` is 10 — both finite, both
    // inside the cap, so without the regex they become a real 16% or 10% sale
    // from a value nobody typed on purpose.
    for (const bad of ['0x10', '1e1', '0b101', '1_5', '+15', 'Infinity']) {
      expect(validateSalePercent(bad), bad).toBeTruthy();
      expect(parseSalePercent(bad), bad).toBe(0);
    }
  });

  it('accepts a trailing % because somebody will type it', () => {
    expect(validateSalePercent('15%')).toBeNull();
    expect(parseSalePercent('15%')).toBe(15);
  });

  it('refuses a negative, an over-cap and more than one decimal', () => {
    expect(validateSalePercent('-5')).toBeTruthy();
    expect(validateSalePercent('100')).toContain(String(MAX_SALE_PCT));
    expect(validateSalePercent('12.55')).toBeTruthy();
  });
});

describe('the sale reaches the places that charge and display', () => {
  const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('🔴 dbToProduct reads the column', () => {
    // Without this the sale silently stops applying: there is no rewritten
    // ladder to fall back on, so customers pay full price while the tile still
    // says 15% off. Exactly how the `unit` column was lost — the static
    // fallback carries these fields inline, so every test passed.
    expect(read('src/lib/productsServer.ts')).toMatch(/salePercent:/);
    expect(read('src/lib/productsServer.ts')).toMatch(/sale_percent/);
  });

  it('the product card reads the sale price, not p.price', () => {
    const src = read('src/components/ProductCard.tsx');
    expect(src).toMatch(/unitPrice\(p\)/);
    expect(src).not.toMatch(/C\$\{p\.price\.toFixed/);
  });

  it('🔴 the JSON-LD offer quotes the sale price', () => {
    // A structured-data price that disagrees with the page is how a rich result
    // is pulled and a Merchant listing suspended — and it validates perfectly
    // while being wrong, so nothing reports it.
    const src = read('src/app/product/[id]/layout.tsx');
    expect(src).toMatch(/price: unitPrice\(p\)/);
  });

  it('🔴 the product page announces the sale over the image', () => {
    // A sale nobody notices is a discount given away for nothing. The card
    // carries a corner badge; this page carries a banner, because the tier grid
    // otherwise states it nine times in small type — as nine labels rather than
    // one offer.
    const src = read('src/app/product/[id]/page.tsx');
    expect(src).toMatch(/salePct > 0 &&/);
    expect(src).toMatch(/\{salePct\}% off sale/);
  });

  it('🔴 the banner is gated on the SALE, never on a compare-at price', () => {
    // A compare-at is a permanent "was". A banner keyed to it would never come
    // down, and a banner that never comes down stops being read inside a week —
    // so when a real sale started, the thing announcing it would already be
    // invisible. `salePct` is read from salePercentFor, which is 0 unless a
    // sale is actually on.
    const src = read('src/app/product/[id]/page.tsx');
    expect(src).toMatch(/const salePct = salePercentFor\(p\);/);
    expect(src).not.toMatch(/compareAt[^\n]{0,40}% off sale/);
  });

  it('checkout prices through packPrice, so the sale is server-authoritative', () => {
    expect(read('src/lib/checkout.ts')).toMatch(/packPrice\(/);
  });

  it('the admin route bounds the value before it reaches Postgres', () => {
    const src = read('src/app/api/admin/products/route.ts');
    expect(src).toMatch(/MAX_SALE_PCT/);
    expect(src).toMatch(/sale_percent/);
  });
});

describe('the migration', () => {
  const sql = readFileSync(
    join(process.cwd(), 'supabase/migrations/2026_09_product_sale_percent.sql'), 'utf8');

  it('adds the column without clobbering an existing one', () => {
    expect(sql).toMatch(/add column if not exists sale_percent/i);
  });

  it('🔴 caps the sale in the database as well as in the app', () => {
    // The app layer can be bypassed — a row written by SQL, an import, a future
    // route. The CHECK is the layer that holds regardless.
    expect(sql).toMatch(/check \(sale_percent >= 0 and sale_percent <= 90\)/i);
    expect(MAX_SALE_PCT).toBe(90);
  });

  it('defaults to no sale', () => {
    expect(sql).toMatch(/default 0/i);
  });
});
