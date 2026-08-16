import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PRODUCTS, packPrice, packTiersFor, cleanPackPrices } from './products';

// The pack ladders live in the database, seeded by
// 2026_08_pack_prices.sql. That file is the record of what every pack size
// costs, and nothing at runtime can tell you it disagrees with the catalogue —
// the product header would read $6 while the Single tile read $7 and neither
// would error. So it is checked here, statically.

const MIGRATION = readFileSync(
  path.join(process.cwd(), 'supabase', 'migrations', '2026_08_pack_prices.sql'),
  'utf8',
);

/** `('blue-razz-30', '{...}'::jsonb, '{...}'::jsonb)` → parsed ladders. */
function laddersFromMigration(): Record<string, { prices: Record<string, number>; was: Record<string, number> }> {
  const out: Record<string, { prices: Record<string, number>; was: Record<string, number> }> = {};
  const rx = /\('([a-z0-9-]+)',\s*'(\{[^']*\})'::jsonb,\s*'(\{[^']*\})'::jsonb\)/g;
  for (const m of MIGRATION.matchAll(rx)) {
    out[m[1]] = { prices: JSON.parse(m[2]), was: JSON.parse(m[3]) };
  }
  return out;
}

describe('pack price ladders', () => {
  const ladders = laddersFromMigration();

  it('parses a ladder for every product in the migration', () => {
    // Guards the regex: if it stops matching, every other test here passes by
    // checking nothing.
    expect(Object.keys(ladders).length).toBe(13);
  });

  it('prices a size the catalogue actually sells', () => {
    for (const id of Object.keys(ladders)) {
      expect(PRODUCTS.some(p => p.id === id), `${id} is not in the catalogue`).toBe(true);
    }
  });

  it('agrees with the catalogue on the single price', () => {
    // The failure this prevents: someone changes `price` in products.ts (or in
    // /admin) and not the ladder. The page header then shows one number and the
    // Single tile another, and nothing anywhere complains.
    for (const [id, { prices }] of Object.entries(ladders)) {
      const p = PRODUCTS.find(x => x.id === id)!;
      expect(prices['1'], `${id} single`).toBe(p.price);
    }
  });

  it('agrees with the catalogue on the was-price', () => {
    for (const [id, { was }] of Object.entries(ladders)) {
      const p = PRODUCTS.find(x => x.id === id)!;
      if (p.compareAt) expect(was['1'], `${id} was`).toBe(p.compareAt);
    }
  });

  it('never prices a bigger pack above a smaller one', () => {
    // A ladder that goes backwards is a typo, and it would sell the 50-pack for
    // more than the 100-pack.
    for (const [id, { prices }] of Object.entries(ladders)) {
      const qtys = Object.keys(prices).map(Number).sort((a, b) => a - b);
      for (let i = 1; i < qtys.length; i++) {
        expect(prices[qtys[i]], `${id}: ${qtys[i]} vs ${qtys[i - 1]}`)
          .toBeGreaterThan(prices[qtys[i - 1]]);
      }
    }
  });

  it('never raises the per-unit price as the pack grows', () => {
    // Buying more must never cost more each. The other direction of the same
    // typo, and the one a customer would actually notice.
    for (const [id, { prices }] of Object.entries(ladders)) {
      const qtys = Object.keys(prices).map(Number).sort((a, b) => a - b);
      for (let i = 1; i < qtys.length; i++) {
        const prev = prices[qtys[i - 1]] / qtys[i - 1];
        const here = prices[qtys[i]] / qtys[i];
        expect(here, `${id}: $${here.toFixed(3)}/ea at ${qtys[i]} vs $${prev.toFixed(3)} at ${qtys[i - 1]}`)
          .toBeLessThanOrEqual(prev + 1e-9);
      }
    }
  });

  it('always discounts against its own was-price, never marks up', () => {
    for (const [id, { prices, was }] of Object.entries(ladders)) {
      for (const q of Object.keys(prices)) {
        if (was[q] === undefined) continue;
        expect(was[q], `${id} @${q}`).toBeGreaterThanOrEqual(prices[q]);
      }
    }
  });

  it('keeps every price to whole cents', () => {
    for (const [id, { prices, was }] of Object.entries(ladders)) {
      for (const [q, v] of [...Object.entries(prices), ...Object.entries(was)]) {
        expect(Number.isInteger(Math.round(v * 100)) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-9,
          `${id} @${q} = ${v}`).toBe(true);
      }
    }
  });

  it('charges the migration price through packPrice, end to end', () => {
    // The numbers the customer is actually billed, for the four that were most
    // overcharged before this existed.
    const check = (id: string, qty: number, expected: number) => {
      const p = { ...PRODUCTS.find(x => x.id === id)!, packPrices: ladders[id].prices };
      expect(packPrice(p, qty), `${id} x${qty}`).toBe(expected);
    };
    check('blue-razz-30', 10, 55);      // was billed 60
    check('blue-razz-30', 100, 450);    // was billed 600
    check('berry-cherry-15', 200, 450); // was billed 600
    check('spearmint-80', 100, 1100);   // was billed 1400
    check('lemon-mit-100', 200, 360);   // was billed 480
  });

  it('offers only the sizes the seller priced', () => {
    // Five of the thirteen have no 200-pack. Advertising one would sell a
    // quantity at a price nobody set.
    const with200 = Object.entries(ladders).filter(([, l]) => '200' in l.prices).map(([id]) => id).sort();
    expect(with200).toEqual(['berry-cherry-15', 'fullspectrum-mint-15', 'lemon-mit-100', 'mojito-15']);

    const p = { ...PRODUCTS.find(x => x.id === 'blue-razz-30')!, packPrices: ladders['blue-razz-30'].prices };
    expect(packTiersFor(p).map(t => t.qty)).toEqual([1, 3, 5, 10, 20, 30, 50, 100]);
  });

  it('survives cleanPackPrices unchanged — nothing in the file is dropped', () => {
    for (const [id, { prices }] of Object.entries(ladders)) {
      expect(cleanPackPrices(prices), id).toEqual(prices);
    }
  });
});
