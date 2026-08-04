import { describe, it, expect } from 'vitest';
import { unitsFor } from './stock';

// The whole reservation rests on this conversion. `qty` counts packs and `pack`
// the units inside one, so a bulk order that treated qty as units would drain a
// fraction of the stock it actually ships — the store would keep selling
// something it no longer has.

describe('unitsFor', () => {
  it('multiplies pack size by quantity', () => {
    // 2 x 10-pack is 20 units, not 2.
    expect(unitsFor([{ id: 'a', qty: 2, pack: 10 }])).toEqual([{ id: 'a', units: 20 }]);
  });

  it('treats a missing pack as single units', () => {
    expect(unitsFor([{ id: 'a', qty: 3 }])).toEqual([{ id: 'a', units: 3 }]);
    expect(unitsFor([{ id: 'a', qty: 3, pack: 1 }])).toEqual([{ id: 'a', units: 3 }]);
  });

  it('combines repeated products into one total', () => {
    // The same product can appear on several lines at different pack sizes.
    // Checking those lines separately would let their sum exceed stock.
    expect(unitsFor([
      { id: 'a', qty: 1, pack: 30 },
      { id: 'a', qty: 2, pack: 10 },
      { id: 'b', qty: 1 },
    ])).toEqual([{ id: 'a', units: 50 }, { id: 'b', units: 1 }]);
  });

  it('drops lines that would reserve nothing', () => {
    expect(unitsFor([{ id: 'a', qty: 0, pack: 10 }])).toEqual([]);
    expect(unitsFor([{ id: '', qty: 5 }])).toEqual([]);
    expect(unitsFor([])).toEqual([]);
  });

  it('never returns a negative or fractional reservation', () => {
    // A tampered payload must not credit stock or ask for a fraction of a unit.
    for (const line of [
      { id: 'a', qty: -5, pack: 10 },
      { id: 'a', qty: 2, pack: -10 },
    ]) {
      for (const r of unitsFor([line])) {
        expect(r.units).toBeGreaterThan(0);
        expect(Number.isInteger(r.units)).toBe(true);
      }
    }
    const fractional = unitsFor([{ id: 'a', qty: 2.7, pack: 1.5 }]);
    for (const r of fractional) expect(Number.isInteger(r.units)).toBe(true);
  });

  it('ignores non-numeric quantities rather than producing NaN', () => {
    // NaN units would make the SQL comparison always false and silently let the
    // order through unreserved.
    const bad = unitsFor([{ id: 'a', qty: 'x' as unknown as number }]);
    for (const r of bad) expect(Number.isFinite(r.units)).toBe(true);
  });
});
