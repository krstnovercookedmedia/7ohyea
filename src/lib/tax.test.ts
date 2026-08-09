import { describe, it, expect } from 'vitest';
import { PROVINCE_TAX, taxFor, calcTax } from './tax';

// Tax is charged to real customers and remitted to real governments. It is also
// the kind of code that looks obviously correct and is trivially wrong at the
// edges, so the edges are what's pinned here rather than the happy path.

describe('taxFor', () => {
  it('returns the right rate for each province', () => {
    expect(taxFor('ON')).toEqual({ label: 'HST', rate: 0.13 });
    expect(taxFor('AB')).toEqual({ label: 'GST', rate: 0.05 });
    expect(taxFor('QC').rate).toBe(0.14975);
  });

  it('is case- and whitespace-insensitive', () => {
    // Province arrives from a form field and a database column, and neither
    // guarantees casing.
    for (const v of ['on', 'On', ' ON ', '  on']) {
      expect(taxFor(v), v).toEqual({ label: 'HST', rate: 0.13 });
    }
  });

  it('falls back to BC for anything unrecognised', () => {
    // Deliberate: BC is the home province, and undercharging is worse than
    // overcharging because the shortfall is still owed.
    for (const v of [undefined, '', '   ', 'XX', 'Ontario', '13']) {
      expect(taxFor(v), String(v)).toEqual(PROVINCE_TAX.BC);
    }
  });

  it('covers every province and territory', () => {
    // A missing entry silently bills BC's 12% to someone in Alberta who owes 5%.
    const expected = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];
    expect(Object.keys(PROVINCE_TAX).sort()).toEqual(expected);
  });

  it('has NS at 14%, not the old 15%', () => {
    // Nova Scotia dropped HST in April 2025. Pinned because a stale rate here is
    // invisible until someone in NS complains.
    expect(PROVINCE_TAX.NS.rate).toBe(0.14);
  });
});

describe('calcTax', () => {
  it('rounds to whole cents', () => {
    // 19.99 * 0.13 = 2.5987, which must not reach a money column.
    expect(calcTax(19.99, 'ON').amount).toBe(2.6);
    expect(calcTax(10, 'ON').amount).toBe(1.3);
  });

  it('rounds half up rather than truncating', () => {
    // QC's 14.975% is the rate most likely to land exactly on a half-cent.
    const r = calcTax(10, 'QC');
    expect(r.amount).toBe(1.5);
    expect(r.rate).toBe(0.14975);
  });

  it('never returns negative tax', () => {
    // A discount larger than the subtotal produces a negative taxable amount,
    // and crediting tax back on it would hand out money.
    expect(calcTax(-50, 'ON').amount).toBe(0);
    expect(calcTax(-0.01, 'BC').amount).toBe(0);
  });

  it('is zero on a zero amount, not NaN', () => {
    expect(calcTax(0, 'ON').amount).toBe(0);
  });

  it('carries the label through for display', () => {
    expect(calcTax(100, 'BC').label).toBe('GST + PST');
    expect(calcTax(100, 'NB').label).toBe('HST');
  });

  it('scales linearly, so a bigger order is not mis-taxed', () => {
    expect(calcTax(1000, 'ON').amount).toBe(130);
    expect(calcTax(0.01, 'ON').amount).toBe(0);
  });
});
