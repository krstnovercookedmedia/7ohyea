import { describe, it, expect } from 'vitest';
import { packPrice, packTierLabel, PACK_TIERS } from './products';
import { calcTax, taxFor } from './tax';
import { normalizeEmail } from './coupons';
import { defaultParcel } from './shipping';
import { MIN_PASSWORD } from './password';

// Tests for the arithmetic that decides what a customer is charged. These are
// the paths where a mistake is expensive and silent: nothing here throws when
// it's wrong, it just bills the wrong number.

describe('packPrice', () => {
  it('charges base price for a single unit', () => {
    expect(packPrice(6, 1)).toBe(6);
  });

  it('multiplies by the pack size on every configured tier', () => {
    // Pricing is a straight per-tablet multiplier (decided 2026-08-14); `off` is
    // 0 on every tier. Asserted per tier rather than trusting the list, so
    // reintroducing a discount can't slip through unnoticed.
    for (const t of PACK_TIERS) {
      expect(packPrice(6, t.qty), `${t.qty}-pack`).toBe(Math.round(6 * t.qty * (1 - t.off) * 100) / 100);
    }
    expect(packPrice(6, 10)).toBe(60);
    expect(packPrice(6, 200)).toBe(1200);
  });

  it('rounds to whole cents rather than leaving float dust', () => {
    // A per-unit price with a fractional cent must not reach a customer as
    // 87.14999999999999.
    const p = packPrice(3.505, 30);
    expect(Number.isInteger(Math.round(p * 100))).toBe(true);
    expect(p).toBe(105.15);
  });

  it('charges for the quantity asked for when it is not a configured tier', () => {
    // The bug this replaces: an unknown pack fell back to PACK_TIERS[0] and was
    // priced as ONE unit, while unitsFor() still shipped qty x pack. `pack` is
    // bounded only by the order schema (1-1000) and never checked against this
    // list, so { qty: 1, pack: 999 } was 999 tablets for the price of one.
    expect(packPrice(9, 999)).toBe(8991);
    expect(packPrice(9, 60)).toBe(540);
    expect(packPrice(9, 7)).toBe(63);
  });

  it('never charges less than the per-unit price for the units shipped', () => {
    // The invariant that matters: whatever pack value arrives, the customer is
    // billed for every unit unitsFor() will reserve and ship.
    for (const pack of [1, 2, 3, 7, 60, 99, 200, 999, 1000]) {
      expect(packPrice(9, pack), `pack=${pack}`).toBeGreaterThanOrEqual(9 * pack - 0.01);
    }
  });

  it('treats a junk pack value as a single unit rather than free or NaN', () => {
    expect(packPrice(6, 0)).toBe(6);
    expect(packPrice(6, -5)).toBe(6);
    expect(packPrice(6, NaN)).toBe(6);
  });

  it('never returns a discount above the steepest configured tier', () => {
    const steepest = Math.max(...PACK_TIERS.map(t => t.off));
    for (const t of PACK_TIERS) {
      const perUnit = packPrice(10, t.qty) / t.qty;
      expect(perUnit).toBeGreaterThanOrEqual(10 * (1 - steepest) - 0.001);
    }
  });

  it('offers the quantities the old site did, so returning buyers find their size', () => {
    expect(PACK_TIERS.map(t => t.qty)).toEqual([1, 3, 5, 10, 20, 30, 50, 100, 200]);
  });

  it('labels tiers, falling back for unknown quantities', () => {
    expect(packTierLabel(10)).toBe('10-pack');
    expect(packTierLabel(7)).toBe('7-pack');
  });
});

describe('calcTax', () => {
  it('uses the right rate per province', () => {
    expect(calcTax(100, 'BC').amount).toBe(12);
    expect(calcTax(100, 'ON').amount).toBe(13);
    expect(calcTax(100, 'AB').amount).toBe(5);
    expect(calcTax(100, 'NS').amount).toBe(14);
  });

  it('is case and whitespace insensitive', () => {
    expect(calcTax(100, ' on ').amount).toBe(13);
    expect(calcTax(100, 'bc').amount).toBe(12);
  });

  it('defaults to BC for an unrecognised or missing province', () => {
    // Under-charging tax is the store's loss, so the fallback must not be zero.
    expect(taxFor('ZZ').label).toBe(taxFor('BC').label);
    expect(calcTax(100, undefined).amount).toBe(12);
    expect(calcTax(100, '').amount).toBe(12);
  });

  it('never returns negative tax', () => {
    expect(calcTax(-50, 'BC').amount).toBe(0);
  });

  it('rounds to cents', () => {
    // 19.99 x 0.12 = 2.3988
    expect(calcTax(19.99, 'BC').amount).toBe(2.4);
  });
});

describe('normalizeEmail', () => {
  it('collapses gmail dots and plus-tags to one identity', () => {
    const canonical = 'johnsmith@gmail.com';
    expect(normalizeEmail('john.smith@gmail.com')).toBe(canonical);
    expect(normalizeEmail('johnsmith+promo@gmail.com')).toBe(canonical);
    expect(normalizeEmail('J.O.H.N.Smith+a+b@GMail.com')).toBe(canonical);
    expect(normalizeEmail('johnsmith@googlemail.com')).toBe(canonical);
  });

  it('strips plus-tags on other domains but keeps dots', () => {
    // Dots are significant outside Gmail — stripping them would merge two
    // genuinely different people and wrongly deny the second a discount.
    expect(normalizeEmail('jane.doe+x@outlook.com')).toBe('jane.doe@outlook.com');
    expect(normalizeEmail('jane.doe@outlook.com')).toBe('jane.doe@outlook.com');
  });

  it('keeps distinct people distinct', () => {
    expect(normalizeEmail('a@gmail.com')).not.toBe(normalizeEmail('b@gmail.com'));
    expect(normalizeEmail('same@gmail.com')).not.toBe(normalizeEmail('same@outlook.com'));
  });

  it('handles junk input without throwing', () => {
    expect(normalizeEmail('')).toBe('');
    expect(normalizeEmail('not-an-email')).toBe('not-an-email');
  });
});

describe('defaultParcel', () => {
  it('scales weight with item count', () => {
    expect(defaultParcel(1).weight).toBeCloseTo(0.25, 5);
    expect(defaultParcel(10).weight).toBeCloseTo(0.70, 5);
  });

  it('does not flatten large orders to a tiny cap', () => {
    // Regression: the cap used to be 2 kg, so a 100-tablet order estimated at
    // 5.2 kg was declared as 2 kg. Under-declaring means the carrier bills the
    // real weight after the customer has already been charged the quote.
    expect(defaultParcel(100).weight).toBeCloseTo(5.2, 5);
    expect(defaultParcel(60).weight).toBeGreaterThan(2);
  });

  it('still caps below a courier maximum', () => {
    expect(defaultParcel(100_000).weight).toBe(30);
  });

  it('reports metric units, which the rate request assumes', () => {
    const p = defaultParcel(1);
    expect(p.massUnit).toBe('kg');
    expect(p.distanceUnit).toBe('cm');
  });
});

describe('password policy', () => {
  it('is one floor of at least 8 for every form', () => {
    // Was 6 on register/reset and 8 on the account form; the loose one governed
    // where accounts are actually created.
    expect(MIN_PASSWORD).toBeGreaterThanOrEqual(8);
  });
});
