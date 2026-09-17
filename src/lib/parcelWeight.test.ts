import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contentWeightKg, TABLET_KG, type WeighedItem } from './parcelWeight';
import { defaultParcel } from './shipping';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
/** Comments describe the bugs below; matching raw text reports the fix as the fault. */
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/**
 * The argument list of the call starting at `at`, balanced.
 *
 * ⚠️ Slicing to the first `)` is wrong here and looked right: `validateShipping(
 * Number(input.shipping)...` closes a paren on its first argument, so the slice
 * ended before the argument being checked for and the assertion failed against
 * correct code.
 */
function argsOf(s: string, at: number): string {
  const open = s.indexOf('(', at);
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) return s.slice(open, i + 1);
  }
  return '';
}

const tab = (qty: number, pack: number): WeighedItem => ({ qty, pack });
const powder = (qty: number, pack: number): WeighedItem => ({ qty, pack, unit: { per: 10 } });

describe('contentWeightKg', () => {
  it('weighs a tablet at one gram', () => {
    expect(TABLET_KG).toBe(0.001);
    expect(contentWeightKg([tab(1, 1)])).toBe(0.001);
  });

  it('counts UNITS, not packs — the fault this replaces', () => {
    // 🔴 The whole bug. `qty` is packs and `pack` is units per pack, so the old
    // `itemCount * 0.05` declared 0.05 kg for both of these.
    expect(contentWeightKg([tab(1, 1)])).toBe(0.001);
    expect(contentWeightKg([tab(1, 100)])).toBe(0.1);
    // Same units, split across packs — the box holds the same goods either way.
    expect(contentWeightKg([tab(2, 50)])).toBe(0.1);
    expect(contentWeightKg([tab(4, 25)])).toBe(0.1);
  });

  it('reads a powder in TENTHS of a gram', () => {
    // 🔴 `pack: 500` is 50 g, not 500 g. Read as tablets this is 0.5 kg — ten
    // times the truth, and enough on its own to push a pouch into a higher tier.
    expect(contentWeightKg([powder(1, 500)])).toBe(0.05);
    expect(contentWeightKg([powder(1, 10)])).toBe(0.001);
    expect(contentWeightKg([powder(2, 500)])).toBe(0.1);
  });

  it('rounds a sub-gram quantity to the nearest gram, and that is immaterial', () => {
    // ⚠️ The result is rounded to the gram, so the 0.5 g powder tier declares
    // 1 g and a 0.4 g quantity declares nothing at all. Stated rather than
    // asserted away: against a 200 g mailer a half-gram is noise, and no
    // rounding at this scale can change the billed tier. What the rounding is
    // actually for is keeping a 17-digit float out of `String(weight)`.
    expect(contentWeightKg([powder(1, 5)])).toBe(0.001);
    expect(contentWeightKg([powder(1, 4)])).toBe(0);
    // And it cannot compound: the sum is rounded once, not per line.
    expect(contentWeightKg([powder(1, 4), powder(1, 4), powder(1, 4)])).toBe(0.001);
  });

  it('sums a mixed basket', () => {
    expect(contentWeightKg([tab(1, 100), powder(1, 500), tab(3, 10)])).toBe(0.18);
  });

  it('returns 0 for nothing rather than guessing', () => {
    expect(contentWeightKg([])).toBe(0);
    expect(contentWeightKg(undefined)).toBe(0);
    expect(contentWeightKg(null)).toBe(0);
  });

  it('rounds to the gram, so no 17-digit float reaches a carrier', () => {
    // The fault `defaultParcel` already carries a note about: `String(weight)`
    // sent 0.30000000000000004 to Canada Post and UPS, both of which rejected
    // it, and the order silently fell back to the flat rate.
    for (let packs = 1; packs <= 60; packs++) {
      const kg = contentWeightKg([tab(packs, 3), powder(packs, 7)]);
      const decimals = (String(kg).split('.')[1] || '').length;
      expect(decimals, `packs=${packs} gave ${kg}`).toBeLessThanOrEqual(4);
    }
  });

  it('treats a missing or nonsense quantity as one, never as zero', () => {
    // An order line that cannot be read must not make the parcel lighter —
    // under-declaring is the direction the carrier bills back for.
    expect(contentWeightKg([{ qty: 0, pack: 0 }])).toBe(0.001);
    expect(contentWeightKg([{}])).toBe(0.001);
    expect(contentWeightKg([{ qty: -5, pack: 100 }])).toBe(0.1);
    expect(contentWeightKg([{ qty: 1, pack: 100, unit: { per: 0 } }])).toBe(0.1);
    expect(contentWeightKg([{ qty: 1, pack: 100, unit: null }])).toBe(0.1);
  });
});

describe('defaultParcel weighs its contents', () => {
  it('adds the mailer to the goods', () => {
    // 0.2 kg mailer + 100 g of tablets.
    expect(defaultParcel(1, [tab(1, 100)]).weight).toBe(0.3);
  });

  it('no longer declares the same weight for one tablet and a 100-pack', () => {
    // 🔴 The reported fault, stated as the two numbers that used to be equal.
    const one = defaultParcel(1, [tab(1, 1)]).weight;
    const hundred = defaultParcel(1, [tab(1, 100)]).weight;
    expect(one).toBe(0.201);
    expect(hundred).toBe(0.3);
    expect(one).not.toBe(hundred);
  });

  it('keeps the old per-pack guess when no lines are available', () => {
    // The two diagnostics have no order behind them. The guess must survive for
    // them and must NOT be reached whenever lines are passed.
    expect(defaultParcel(1).weight).toBe(0.25);
    expect(defaultParcel(4).weight).toBe(0.4);
    // 4 packs of one tablet is 4 g, not 200 g — passing lines overrides it.
    expect(defaultParcel(4, [tab(4, 1)]).weight).toBe(0.204);
  });

  it('an empty lines array falls back rather than declaring a mailer of air', () => {
    expect(defaultParcel(3, []).weight).toBe(defaultParcel(3).weight);
  });

  it('stays under the 1 lb tier for a realistic order', () => {
    // The point of the whole change: Kyle's parcels are meant to be under 1 lb.
    // 200 tablets — the largest tier the store sells — plus the mailer.
    const kg = defaultParcel(1, [tab(1, 200)]).weight;
    expect(kg).toBe(0.4);
    expect(kg / 0.45359237).toBeLessThan(1);
    // And the case that used to tip over: six separate packs.
    expect(defaultParcel(6, [tab(6, 10)]).weight / 0.45359237).toBeLessThan(1);
    // The old guess for that same order.
    expect(defaultParcel(6).weight).toBe(0.5);
  });

  it('respects SHIP_PARCEL_MAX_KG', () => {
    const prev = process.env.SHIP_PARCEL_MAX_KG;
    process.env.SHIP_PARCEL_MAX_KG = '0.25';
    try {
      expect(defaultParcel(1, [tab(1, 200)]).weight).toBe(0.25);
    } finally {
      if (prev === undefined) delete process.env.SHIP_PARCEL_MAX_KG;
      else process.env.SHIP_PARCEL_MAX_KG = prev;
    }
  });
});

describe('every parcel the carriers are asked about is weighed', () => {
  // 🔴 A call site that forgets its lines silently reinstates the old guess:
  // the quote succeeds, the rate looks plausible, and nothing anywhere reports
  // it. The three paths that HAVE an order must all pass one.
  const paths = [
    ['src/lib/checkout.ts', 'validateShipping('],
    ['src/app/api/shipping-rates/route.ts', 'defaultParcel('],
    ['src/app/api/admin/shipping/route.ts', 'defaultParcel('],
  ] as const;

  for (const [file, call] of paths) {
    it(`${file} passes the order's lines`, () => {
      const s = strip(src(file));
      const at = s.indexOf(call);
      expect(at, `${call} not found in ${file}`).toBeGreaterThan(-1);
      const args = argsOf(s, at);
      expect(args, `${call} in ${file} was not passed the lines`).toMatch(/weighed/);
    });

    it(`${file} builds the weights from the CATALOGUE, not the request`, () => {
      // The client sends ids; `unit` decides whether `pack: 500` is 50 g or
      // 500 g. Taking it from the body would let a hostile order declare a
      // featherweight parcel and buy postage the goods cannot ship on.
      const s = strip(src(file));
      const at = s.indexOf('weighed');
      expect(at).toBeGreaterThan(-1);
      const decl = s.slice(at, at + 700);
      expect(decl).toMatch(/unit:\s*(p\.unit|\w*[Cc]atalog\w*\.find)/);
    });
  }
});

describe('parcelWeight.ts stays import-free', () => {
  it('imports nothing', () => {
    // The checkout path reads it and `shipping.ts` carries the whole carrier
    // integration plus `reportError` → `createServiceClient`. Same rule as
    // shippingRates.ts / fx.ts / shipServices.ts / packStock.ts.
    const s = strip(src('src/lib/parcelWeight.ts'));
    expect(s).not.toMatch(/^\s*import\s/m);
    expect(s).not.toMatch(/\brequire\s*\(/);
  });

  it('keeps the tablet weight in exactly one place', () => {
    const s = strip(src('src/lib/parcelWeight.ts'));
    expect(s.match(/0\.001/g) || []).toHaveLength(1);
  });
});
