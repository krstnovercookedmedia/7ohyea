import { describe, it, expect } from 'vitest';
import { normalizeEmail, validateDiscount } from './coupons';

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

// The scheduled-start gate. A code can now be created before its sale begins,
// which is the whole point of the start date — so `starts_at` in the future has
// to be refused even though the row is `active`. Without this the admin would
// show "Scheduled" while the code already discounted orders.

/** Minimal Supabase stub returning one discount row. */
function sbWith(row: Record<string, unknown>) {
  const chain: Record<string, unknown> = {
    select: () => chain, eq: () => chain,
    single: () => Promise.resolve({ data: row, error: null }),
    then: (res: (v: { data: unknown; error: null }) => unknown) => res({ data: [], error: null }),
  };
  return { from: () => chain, auth: { getUser: () => Promise.resolve({ data: { user: null } }) } };
}

const CODE = {
  id: 'd1', code: 'SPRING', type: 'percent', value: 10,
  active: true, max_uses: null, uses_count: 0, login_required: false,
};
const future = new Date(Date.now() + 864e5).toISOString();
const past = new Date(Date.now() - 864e5).toISOString();

describe('validateDiscount scheduling', () => {
  it('accepts a code with no start date', async () => {
    // Every code created before starts_at existed has null here.
    const r = await validateDiscount(sbWith({ ...CODE }), 'SPRING', 100);
    expect(r.valid).toBe(true);
    expect(r.savings).toBe(10);
  });

  it('refuses a code whose start is in the future', async () => {
    const r = await validateDiscount(sbWith({ ...CODE, starts_at: future }), 'SPRING', 100);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/active yet/i);
    expect(r.savings).toBe(0);
  });

  it('accepts a code whose start has passed', async () => {
    const r = await validateDiscount(sbWith({ ...CODE, starts_at: past }), 'SPRING', 100);
    expect(r.valid).toBe(true);
  });

  it('accepts a code inside its window', async () => {
    const r = await validateDiscount(sbWith({ ...CODE, starts_at: past, expires_at: future }), 'SPRING', 100);
    expect(r.valid).toBe(true);
  });

  it('still refuses an expired code', async () => {
    const r = await validateDiscount(sbWith({ ...CODE, starts_at: past, expires_at: past }), 'SPRING', 100);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/expired/i);
  });

  it('reports "not started" rather than "expired" on a backwards window', async () => {
    // Ends before it starts. Both tests fire; the message the operator needs is
    // the one about the start, and it matches what the admin badge shows.
    const r = await validateDiscount(sbWith({ ...CODE, starts_at: future, expires_at: past }), 'SPRING', 100);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/active yet/i);
  });

  it('lets `active: false` win over a live window', async () => {
    const r = await validateDiscount(sbWith({ ...CODE, active: false, starts_at: past }), 'SPRING', 100);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/isn't active anymore/i);
  });

  it('enforces min_order, the column the migration finally adds', async () => {
    // coupons.ts has always read `min_order`, and no migration created it — so
    // this check silently never fired and the COMEBACK5 seed insert referenced
    // a column that did not exist.
    const under = await validateDiscount(sbWith({ ...CODE, min_order: 50 }), 'SPRING', 40);
    expect(under.valid).toBe(false);
    expect(under.error).toMatch(/\$50\.00/);
    const over = await validateDiscount(sbWith({ ...CODE, min_order: 50 }), 'SPRING', 60);
    expect(over.valid).toBe(true);
  });
});
