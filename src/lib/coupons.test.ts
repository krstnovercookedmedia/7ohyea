import { describe, it, expect } from 'vitest';
import { normalizeEmail } from './coupons';

// normalizeEmail is what makes a one-per-account discount limit mean anything.
// If it under-normalises, the same person claims a code repeatedly with address
// tricks. If it over-normalises, two different people collide and the second is
// wrongly refused. Both failures are silent, which is why they're pinned.

describe('normalizeEmail', () => {
  it('lowercases and trims', () => {
    expect(normalizeEmail('  Someone@Example.COM ')).toBe('someone@example.com');
  });

  it('strips a plus tag on any domain', () => {
    // The cheapest way to look like a new customer.
    expect(normalizeEmail('kris+deal1@outlook.com')).toBe('kris@outlook.com');
    expect(normalizeEmail('kris+a+b@outlook.com')).toBe('kris@outlook.com');
  });

  it('strips dots on Gmail, where they are not significant', () => {
    expect(normalizeEmail('k.r.i.s@gmail.com')).toBe('kris@gmail.com');
    expect(normalizeEmail('kris@gmail.com')).toBe('kris@gmail.com');
  });

  it('folds googlemail.com onto gmail.com', () => {
    // Same mailbox, different spelling — Google treats them as one address.
    expect(normalizeEmail('k.ris+x@googlemail.com')).toBe('kris@gmail.com');
  });

  it('does NOT strip dots on other domains', () => {
    // Dots are significant almost everywhere else. Stripping them would merge
    // first.last@company.com with firstlast@company.com — two real people.
    expect(normalizeEmail('first.last@company.com')).toBe('first.last@company.com');
    expect(normalizeEmail('first.last@outlook.com')).toBe('first.last@outlook.com');
  });

  it('collapses every variant of one Gmail address to the same key', () => {
    const variants = [
      'kristine@gmail.com',
      'Kristine@Gmail.com',
      'k.r.i.s.t.i.n.e@gmail.com',
      'kristine+shop@gmail.com',
      'K.ristine+a@googlemail.com',
      '  kristine@gmail.com  ',
    ];
    const normalised = new Set(variants.map(normalizeEmail));
    expect([...normalised]).toEqual(['kristine@gmail.com']);
  });

  it('keeps genuinely different addresses distinct', () => {
    const distinct = ['a@gmail.com', 'b@gmail.com', 'a@outlook.com', 'a.b@outlook.com'];
    expect(new Set(distinct.map(normalizeEmail)).size).toBe(distinct.length);
  });

  it('does not throw on junk input', () => {
    // It is called with whatever arrived in the request body.
    for (const v of ['', '   ', 'nodomain', '@nolocal.com', '@', 'a@b@c']) {
      expect(() => normalizeEmail(v), v).not.toThrow();
    }
    expect(normalizeEmail('nodomain')).toBe('nodomain');
    expect(normalizeEmail('')).toBe('');
  });

  it('is idempotent', () => {
    // It is applied at write time and again at read time; a second pass must
    // not change the answer or the two would stop matching.
    for (const v of ['k.r+x@gmail.com', 'first.last@company.com', 'nodomain', '']) {
      expect(normalizeEmail(normalizeEmail(v)), v).toBe(normalizeEmail(v));
    }
  });
});
