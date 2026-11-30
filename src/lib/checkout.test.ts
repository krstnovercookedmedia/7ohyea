import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { FLAT_RATE_FALLBACK } from './shippingRates';
import { priceOrder } from './checkout';
import { flushReports } from './report';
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

// Read from the source, not typed: at a hardcoded 12 these tests would have
// gone green against a fallback that had moved to 20.
const FLAT_SHIP = FLAT_RATE_FALLBACK;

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
    // Derived from the constant rather than typed. Written out as 2.16/20.16
    // these read as verified arithmetic while silently encoding a $12 fallback
    // that has since moved to $20.
    expect(q.taxAmount).toBeCloseTo((6 + FLAT_SHIP) * 0.12, 2);
    expect(q.total).toBeCloseTo(6 + FLAT_SHIP + q.taxAmount, 2);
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
    expect(r.quote.total).toBeCloseTo(6 + FLAT_SHIP + r.quote.taxAmount, 2);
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

  it('🔴 charges the sale price when a product is on a percentage sale', async () => {
    // The whole point of storing a percentage instead of rewriting the ladder
    // is that the discount rides the SAME path checkout already recomputes
    // every order from. If it only reached the tile, the customer would see
    // 15% off and be billed in full — the failure nobody notices until a
    // chargeback, because the order confirmation and the invoice agree with
    // each other and only the page disagreed.
    const onSale = [{ ...product('tab-a', 6), salePercent: 15 }, ...CATALOG.slice(1)];
    const r = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1, pack: 10 }], address: BC }, onSale);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.subtotal).toBe(51);           // 10 x $6 = $60, less 15%
  });

  it('🔴 a sale cannot be claimed by the client, only by the catalogue', async () => {
    // The order body is attacker-controlled; the catalogue passed to priceOrder
    // is not. A `salePercent` in the request must be worth nothing.
    const hostile = { id: 'tab-a', qty: 1, pack: 10, salePercent: 90 } as unknown as { id: string; qty: number; pack: number };
    const r = await priceOrder(fakeSb(), { items: [hostile], address: BC }, CATALOG);
    if (!r.ok) throw new Error('expected ok');
    expect(r.quote.subtotal).toBe(60);           // full price, sale ignored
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
    expect(on.quote.taxAmount).toBeCloseTo((6 + FLAT_SHIP) * 0.13, 2);   // ON is 13%
    expect(ab.quote.taxAmount).toBeCloseTo((6 + FLAT_SHIP) * 0.05, 2);   // AB is 5%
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

  // No free-shipping threshold — removed 2026-08-29 at the owner's instruction.
  //
  // This has moved twice and the tests move with it, so the history is worth
  // stating: the city pages advertised "free shipping on orders over $300" in
  // thirteen places while priceOrder applied no threshold at all, which was
  // closed by making the offer real. It is now closed the other way. What used
  // to be five tests proving shipping was waived is one proving it never is.
  describe('shipping is charged on every order', () => {
    const SMALL = [{ id: 'tab-a', qty: 1 }];       // $6
    const LARGE = [{ id: 'powder', qty: 20 }];     // $1000 — far past the old $300

    it('charges the rate on a large order, where it used to be waived', async () => {
      const r = await priceOrder(fakeSb(), { items: LARGE, address: BC }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      expect(r.quote.subtotal).toBeGreaterThan(300);
      expect(r.quote.shipping).toBe(FLAT_SHIP);
    });

    it('charges the same rate on a small one', async () => {
      const r = await priceOrder(fakeSb(), { items: SMALL, address: BC }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      expect(r.quote.shipping).toBe(FLAT_SHIP);
    });

    it('taxes the shipping it charges', async () => {
      // The mirror of the old test. While shipping was waived the risk was
      // taxing a charge that never happened; now it is forgetting to tax one
      // that did.
      const r = await priceOrder(fakeSb(), { items: LARGE, address: BC }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      const q = r.quote;
      expect(q.taxAmount).toBeCloseTo((q.subtotal + q.shipping) * 0.12, 2);
      expect(q.total).toBeCloseTo(q.subtotal + q.shipping + q.taxAmount, 6);
    });

    it('does not let a discount code turn shipping free', async () => {
      const sb = fakeSb({
        discountRow: { id: 'd1', code: 'SAVE50', type: 'fixed', value: 50, active: true, login_required: false },
      });
      const r = await priceOrder(sb, { items: LARGE, address: BC, discount_code: 'SAVE50' }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      expect(r.quote.discountAmount).toBeGreaterThan(0);
      expect(r.quote.shipping).toBe(FLAT_SHIP);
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

  it('the flat-rate fallback report leaves no network request or pending work behind', async () => {
    // Regression: every test here passed and CI still exited 1 with
    // `EnvironmentTeardownError: Closing rpc while "onUserConsoleLog" was
    // pending`. The fallback fires `void reportError('shipping.flat', ...)`,
    // which used to send a real request to placeholder.supabase.co that
    // outlived the test and logged its failure during worker teardown.
    const fetchSpy = vi.fn(async () => { throw new Error('no network in unit tests'); });
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const r = await priceOrder(fakeSb(), { items: [{ id: 'tab-a', qty: 1 }], address: BC }, CATALOG);
      if (!r.ok) throw new Error('expected ok');
      expect(r.quote.shipping).toBe(FLAT_SHIP);
      await flushReports();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
