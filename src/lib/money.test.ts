import { describe, it, expect } from 'vitest';
import { packPrice, packTierLabel, packTiersFor, packCompareAt, packSavingPct, productSupportsPacks, PACK_TIERS } from './products';
import type { Product } from './products';

// A minimal product to spread over; only the pricing fields matter here.
const BASE = {
  id: 'x', name: 'x', sub: '', cat: 'tab7oh', strength: 's30', tone: 't1',
  price: 0, count: '', mg: '', purity: '', form: '', rating: 0, reviews: 0,
  blurb: '', use: '', serving: '', batch: '',
} as Product;
import { calcTax, taxFor } from './tax';
import { normalizeEmail } from './coupons';
import { defaultParcel } from './shipping';
import { MIN_PASSWORD } from './password';

// Tests for the arithmetic that decides what a customer is charged. These are
// the paths where a mistake is expensive and silent: nothing here throws when
// it's wrong, it just bills the wrong number.

describe('packPrice', () => {
  // packPrice takes the product, not a bare number: the price of a 10-pack is a
  // property of THAT product's ladder, not of its single price.
  const noLadder = { price: 6 };
  const nine = { price: 9 };

  // The real Blue Raspberry ladder from the Wix catalogue export.
  const razz = {
    price: 6,
    packPrices: { '1': 6, '3': 17, '5': 28, '10': 55, '20': 105, '30': 155, '50': 250, '100': 450 },
  };

  it('charges base price for a single unit', () => {
    expect(packPrice(noLadder, 1)).toBe(6);
  });

  it('uses the product ladder in preference to multiplying', () => {
    // The whole point of the change: 10 x $6 is $60, but a 10-pack costs $55.
    expect(packPrice(razz, 10)).toBe(55);
    expect(packPrice(razz, 100)).toBe(450);
    expect(packPrice(noLadder, 10)).toBe(60);
  });

  it('multiplies by the pack size when the product has no ladder', () => {
    for (const t of PACK_TIERS) {
      expect(packPrice(noLadder, t.qty), `${t.qty}-pack`).toBe(Math.round(6 * t.qty * 100) / 100);
    }
    expect(packPrice(noLadder, 200)).toBe(1200);
  });

  it('rounds to whole cents rather than leaving float dust', () => {
    const p = packPrice({ price: 3.505 }, 30);
    expect(Number.isInteger(Math.round(p * 100))).toBe(true);
    expect(p).toBe(105.15);
  });

  it('charges for the quantity asked for when it is not a configured tier', () => {
    // The bug this replaces: an unknown pack fell back to PACK_TIERS[0] and was
    // priced as ONE unit, while unitsFor() still shipped qty x pack. `pack` is
    // bounded only by the order schema (1-1000) and never checked against the
    // tier list, so { qty: 1, pack: 999 } was 999 tablets for the price of one.
    expect(packPrice(nine, 999)).toBe(8991);
    expect(packPrice(nine, 60)).toBe(540);
    expect(packPrice(nine, 7)).toBe(63);
    // Same rule with a ladder: 7 is not one of Blue Razz's sizes.
    expect(packPrice(razz, 7)).toBe(42);
  });

  it('never charges less than the per-unit price for units NOT in the ladder', () => {
    // A quantity the seller never priced must not be inferred from a nearby
    // discount. 99 is not a tier, so it costs 99 x $6 and not 99/100 of $450.
    expect(packPrice(razz, 99)).toBe(594);
    for (const pack of [2, 7, 60, 99, 999, 1000]) {
      expect(packPrice(razz, pack), `pack=${pack}`).toBe(6 * pack);
    }
  });

  it('treats a junk pack value as a single unit rather than free or NaN', () => {
    expect(packPrice(noLadder, 0)).toBe(6);
    expect(packPrice(noLadder, -5)).toBe(6);
    expect(packPrice(noLadder, NaN)).toBe(6);
    expect(packPrice(razz, 0)).toBe(6);
  });

  it('ignores a corrupt ladder rather than charging what it says', () => {
    // The ladder is admin-editable and comes from the database, and unlike a
    // single price there is no sane upper bound to check a discount against —
    // so anything that is not a positive finite number is dropped, and the
    // entry falls through to qty x price, which cannot undercharge.
    const bad = {
      price: 6,
      packPrices: {
        '10': 0, '20': -50, '30': NaN, '50': Infinity,
        '100': 'free', '2.5': 12, '0': 99, '2000': 1,
        '5': 28,
      } as unknown as Record<string, number>,
    };
    expect(packPrice(bad, 10)).toBe(60);
    expect(packPrice(bad, 20)).toBe(120);
    expect(packPrice(bad, 30)).toBe(180);
    expect(packPrice(bad, 50)).toBe(300);
    expect(packPrice(bad, 100)).toBe(600);
    expect(packPrice(bad, 5)).toBe(28);   // the one good entry still applies
  });

  it('survives a ladder that is not an object at all', () => {
    for (const junk of [null, undefined, [], 'x', 5, true]) {
      const p = { price: 6, packPrices: junk as unknown as Record<string, number> };
      expect(packPrice(p, 10), String(junk)).toBe(60);
      expect(productSupportsPacks({ ...BASE, ...p })).toBe(true); // still tab7oh
    }
  });

  it('offers exactly the sizes in the ladder, and the default list without one', () => {
    expect(packTiersFor({ ...BASE, ...razz }).map(t => t.qty)).toEqual([1, 3, 5, 10, 20, 30, 50, 100]);
    expect(packTiersFor({ ...BASE, price: 6 }).map(t => t.qty)).toEqual([1, 3, 5, 10, 20, 30, 50, 100, 200]);
    // Sorted numerically, not as strings — "100" must not sort before "20".
    const jumbled = { ...BASE, price: 3, packPrices: { '200': 450, '20': 52.5, '100': 250, '3': 8.5, '1': 3 } };
    expect(packTiersFor(jumbled).map(t => t.qty)).toEqual([1, 3, 20, 100, 200]);
  });

  it('shows a saving only when the was-price is genuinely higher', () => {
    const withWas = { ...BASE, price: 6, packPrices: { '10': 55 }, packCompareAt: { '10': 70 } };
    expect(packCompareAt(withWas, 10)).toBe(70);
    expect(packSavingPct(withWas, 10)).toBe(21);
    // Equal or lower is not a saving and must not be shown as one.
    expect(packCompareAt({ ...withWas, packCompareAt: { '10': 55 } }, 10)).toBeUndefined();
    expect(packCompareAt({ ...withWas, packCompareAt: { '10': 40 } }, 10)).toBeUndefined();
    expect(packSavingPct({ ...withWas, packCompareAt: { '10': 40 } }, 10)).toBe(0);
  });

  it('falls back to compareAt x qty when the ladder has no was-price', () => {
    const p = { ...BASE, price: 6, compareAt: 7, packPrices: { '10': 55 } };
    expect(packCompareAt(p, 10)).toBe(70);
    expect(packCompareAt({ ...BASE, price: 6, packPrices: { '10': 55 } }, 10)).toBeUndefined();
  });

  it('labels tiers, falling back for unknown quantities', () => {
    expect(packTierLabel(10)).toBe('10-pack');
    expect(packTierLabel(7)).toBe('7-pack');
    expect(packTierLabel(1)).toBe('Single');
  });

  it('offers the quantities the old site did as the default, for returning buyers', () => {
    expect(PACK_TIERS.map(t => t.qty)).toEqual([1, 3, 5, 10, 20, 30, 50, 100, 200]);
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
