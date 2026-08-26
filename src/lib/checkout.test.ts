import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { priceOrder } from './checkout';
import { FREE_SHIPPING_MIN } from './shippingRates';
import type { Product } from './products';

// End-to-end tests for the checkout pricing pipeline: items in, money out.
//
// The individual pieces (packPrice, calcTax, quoteRedemption) have their own
// tests. What these cover is the part no unit test can — that the stages compose
// in the right ORDER. Get that wrong and every number is still individually
// correct while the customer is charged the wrong total: tax on money they
// didn't spend, or a percentage discount applied after tax instead of before.
//
// No Shippo keys are set under test, so shipping deterministically falls back to
// the flat $12 rate.

const FLAT_SHIP = 12;

function product(id: string, price: number, cat: Product['cat'] = 'tab7oh'): Product {
  return {
    id, name: id, sub: '', cat, strength: 's30', tone: 't1', price,
    count: '', mg: '', purity: '', form: '', rating: 5, reviews: 0, blurb: '',
  } as Product;
}

const CATALOG: Product[] = [product('tab-a', 6), product('tab-b', 3), product('powder', 50, 'powder')];

/** Supabase stub. No discount rows and no points unless a test supplies them. */
function fakeSb(opts: { balance?: number; config?: Record<string, string>; discountRow?: Record<string, unknown> } = {}) {
  const rowsFor = (table: string): Record<string, unknown>[] => {
    if (table === 'loyalty_points') return opts.balance ? [{ points: opts.balance }] : [];
    if (table === 'site_content') {
      const cfg = opts.config ?? {};
      return Object.entries(cfg).map(([key, value]) => ({ key, value }));
    }
    if (table === 'discount_codes') return opts.discountRow ? [opts.discountRow] : [];
    return [];
  };

  const builder = (table: string) => {
    const rows = rowsFor(table);
    const chain: Record<string, unknown> = {
      select: () => chain, eq: () => chain, in: () => chain, not: () => chain,
      limit: () => chain, ilike: () => chain, neq: () => chain, gte: () => chain, lte: () => chain,
      order: () => chain,
      maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
      single: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
      upsert: () => Promise.resolve({ error: null }),
      insert: () => Promise.resolve({ error: null }),
      then: (res: (v: { data: unknown; error: null }) => unknown) => res({ data: rows, error: null }),
    };
    return chain;
  };

  return {
    from: builder,
    // No token is passed in these tests, so resolveUserId short-circuits before
    // this is reached; present so the shape is complete.
    auth: { getUser: () => Promise.resolve({ data: { user: null } }) },
    rpc: () => Promise.resolve({ data: null, error: null }),
  } as unknown as SupabaseClient;
}

const BC = { province: 'BC', street: '1 Main St', city: 'Vancouver', postal: 'V6B1A1' };

describe('priceOrder', () => {
  it('prices a simple single-item order', async () => {
    const r = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1 }], address: BC }, CATALOG);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const q = r.quote;
    expect(q.subtotal).toBe(6);
    expect(q.shipping).toBe(FLAT_SHIP);
    expect(q.taxAmount).toBe(2.16);              // 12% of (6 + 12)
    expect(q.total).toBe(20.16);
  });

  it('ignores the client-supplied total and prices from the catalogue', async () => {
    // The whole point of doing this server-side: a forged price must not stick.
    const r = await priceOrder(fakeSb(), {
      items: [{ id: 'tab-a', qty: 1 }],
      address: BC,
      // @ts-expect-error deliberately forging fields the pipeline must ignore
      subtotal: 0.01, total: 0.01, price: 0.01,
    }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.subtotal).toBe(6);
    expect(r.quote.total).toBe(20.16);
  });

  it('charges for every unit in a pack, not one unit at the pack label', async () => {
    // Pricing is a straight per-tablet multiplier, so a 10-pack is 10 x $6.
    // The assertion that matters is the lower bound: this line previously came
    // out at $6 for ten tablets, because an unrecognised pack size fell back to
    // the single-unit tier while the order still shipped qty x pack.
    const r = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1, pack: 10 }], address: BC }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.subtotal).toBe(60);
  });

  it('charges for a pack size that is not an offered tier', async () => {
    // `pack` is bounded only by the order schema (1-1000) and never checked
    // against PACK_TIERS, so a hand-crafted request can name any size. It must
    // be billed for what it ships.
    const r = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1, pack: 999 }], address: BC }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.subtotal).toBe(5994);         // 999 x $6, not $6
  });

  it('sums multiple lines including different pack sizes', async () => {
    const r = await priceOrder(fakeSb(), {
      items: [{ id: 'tab-a', qty: 2 }, { id: 'tab-b', qty: 1, pack: 10 }],
      address: BC,
    }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.subtotal).toBe(12 + 30);      // 2x$6, then 10x$3
  });

  it('rejects an unknown product instead of silently pricing it at zero', async () => {
    const r = await priceOrder(fakeSb(), { items: [{ id: 'ghost', qty: 1 }], address: BC }, CATALOG);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain('ghost');
  });

  it('taxes by destination province, not a fixed rate', async () => {
    const on = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1 }], address: { ...BC, province: 'ON' } }, CATALOG);
    const ab = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1 }], address: { ...BC, province: 'AB' } }, CATALOG);
    if (!on.ok || !ab.ok) throw new Error('expected ok');
    expect(on.quote.taxAmount).toBe(2.34);       // 13% of 18
    expect(ab.quote.taxAmount).toBe(0.9);        // 5% of 18
    expect(on.quote.total).toBeGreaterThan(ab.quote.total);
  });

  it('taxes shipping as well as goods', async () => {
    const r = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1 }], address: BC }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    // 12% of goods alone would be 0.72; the extra confirms shipping is included.
    expect(r.quote.taxAmount).toBeGreaterThan(0.72);
    expect(r.quote.taxAmount).toBeCloseTo((6 + FLAT_SHIP) * 0.12, 2);
  });

  it('falls back to the flat rate when the client claims an unmatched shipping price', async () => {
    // A tampered shipping amount must not be honoured just because it was sent.
    const r = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1 }], address: BC, shipping: 0 }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.shipping).toBe(FLAT_SHIP);
  });

  it('defaults to e-Transfer and only accepts the three known methods', async () => {
    for (const [sent, expected] of [
      ['card', 'card'], ['crypto', 'crypto'], ['etransfer', 'etransfer'],
      ['bitcoin', 'etransfer'], [undefined, 'etransfer'], ['', 'etransfer'],
    ] as const) {
      const r = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1 }], address: BC, payment_method: sent }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      expect(r.quote.paymentMethod, `sent ${String(sent)}`).toBe(expected);
    }
  });

  it('trims and length-caps the referral code', async () => {
    const r = await priceOrder(fakeSb(), {
      items: [{ id: 'tab-a', qty: 1 }], address: BC, referral_code: '  ' + 'X'.repeat(80) + '  ',
    }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.referralCode.length).toBe(32);
    expect(r.quote.referralCode).not.toMatch(/\s/);
  });

  it('ignores a non-string referral code', async () => {
    const r = await priceOrder(fakeSb(), {
      items: [{ id: 'tab-a', qty: 1 }], address: BC, referral_code: { evil: true },
    }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.referralCode).toBe('');
  });

  it('redeems no points for a guest, however many are requested', async () => {
    // Loyalty is account-holders-only; no token means no redemption.
    const r = await priceOrder(fakeSb({ balance: 1000, config: { loyalty_enabled: '1' } }), {
      items: [{ id: 'tab-a', qty: 1 }], address: BC, points_redeem: 500,
    }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.pointsRedeemed).toBe(0);
    expect(r.quote.pointsDiscount).toBe(0);
    expect(r.quote.loyaltyUserId).toBeNull();
  });

  it('never returns a negative total', async () => {
    const r = await priceOrder(fakeSb(), {
      items: [{ id: 'tab-a', qty: 1 }], address: BC, points_redeem: 999_999,
    }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.total).toBeGreaterThan(0);
  });

  // Shipping is waived at or above FREE_SHIPPING_MIN. Worth knowing why the
  // constant exists: the city pages advertised "free shipping on orders over
  // $300" in thirteen places while the pricing code applied no threshold at all,
  // so a customer who added a third item to clear $300 was still charged $12 at
  // the last step. The claims were stripped; this makes the offer real.
  describe('free shipping above the threshold', () => {
    const AT = [{ id: 'tab-a', qty: 50 }];         // 50 x $6 = $300 exactly
    const BELOW = [{ id: 'tab-a', qty: 49 }];      // $294
    const ABOVE = [{ id: 'powder', qty: 8 }];      // $400

    it('waives shipping at exactly the threshold', async () => {
      // The edge the copy is vaguest about: it says "over $300", and a $300.00
      // cart being charged $12 is a support ticket every time.
      const r = await priceOrder(fakeSb(), { items: AT, address: BC }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      expect(r.quote.subtotal).toBe(FREE_SHIPPING_MIN);
      expect(r.quote.shipping).toBe(0);
    });

    it('still charges the flat rate just below it', async () => {
      const r = await priceOrder(fakeSb(), { items: BELOW, address: BC }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      expect(r.quote.subtotal).toBeLessThan(FREE_SHIPPING_MIN);
      expect(r.quote.shipping).toBe(FLAT_SHIP);
    });

    it('does not tax shipping it never charged', async () => {
      // The bug this guards: waiving the charge but leaving it in the tax base,
      // so the customer pays 12% of a $12 they were told was free.
      const r = await priceOrder(fakeSb(), { items: ABOVE, address: BC }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      const q = r.quote;
      expect(q.shipping).toBe(0);
      expect(q.taxAmount).toBeCloseTo(q.subtotal * 0.12, 2);
      expect(q.total).toBeCloseTo(q.subtotal + q.taxAmount, 6);
    });

    it('decides on the subtotal, so a coupon cannot bring the charge back', async () => {
      // Measured after discounts, a $300 cart with a code applied drops below the
      // line and a shipping charge appears BECAUSE the customer saved money. The
      // cart shows shipping live, so they would watch it happen.
      const sb = fakeSb({
        // login_required defaults to true in validateDiscount and there's no
        // token here; without this the code is rejected and the test would pass
        // on a discount that never applied.
        discountRow: { id: 'd1', code: 'SAVE50', type: 'fixed', value: 50, active: true, login_required: false },
      });
      const r = await priceOrder(sb, { items: AT, address: BC, discount_code: 'SAVE50' }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      expect(r.quote.discountAmount).toBeGreaterThan(0);
      expect(r.quote.shipping).toBe(0);
    });

    it('overrides a claimed carrier rate rather than adding to it', async () => {
      // A qualifying order ships free even when the browser sends a real carrier
      // price it picked before the cart crossed the threshold.
      const r = await priceOrder(fakeSb(), { items: AT, address: BC, shipping: 24.85 }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      expect(r.quote.shipping).toBe(0);
    });
  });

  it('prices an empty cart as shipping-free rather than throwing', async () => {
    const r = await priceOrder(fakeSb(), { items: [], address: BC }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.subtotal).toBe(0);
    expect(r.quote.itemCount).toBe(0);
  });

  it('handles a missing address without throwing', async () => {
    // Defaults to the home province rather than charging no tax.
    const r = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1 }] }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.taxAmount).toBeGreaterThan(0);
  });

  it('keeps the total internally consistent', async () => {
    // total must always equal its parts; a drifting formula is how rounding bugs
    // reach a customer's card.
    for (const items of [
      [{ id: 'tab-a', qty: 1 }],
      [{ id: 'tab-a', qty: 3, pack: 30 }],
      [{ id: 'powder', qty: 2 }, { id: 'tab-b', qty: 1, pack: 60 }],
    ]) {
      const r = await priceOrder(fakeSb(), { items, address: BC }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      const q = r.quote;
      const expected = q.subtotal + q.shipping - q.discountAmount - q.pointsDiscount + q.taxAmount;
      expect(q.total).toBeCloseTo(expected, 6);
      expect(q.total).toBeGreaterThan(0);
    }
  });

  it('prices powders without applying tablet pack tiers', async () => {
    const r = await priceOrder(fakeSb(), { items: [{ id: 'powder', qty: 2 }], address: BC }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.subtotal).toBe(100);
  });
});
