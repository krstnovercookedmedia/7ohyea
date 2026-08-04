import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { quoteRedemption, reverseOrderPoints, tierMultiplier, type LoyaltyConfig } from './loyalty';

// The loyalty ledger is append-only and its rows are idempotent, which means a
// wrong entry cannot be corrected by retrying — it has to be surgically removed
// from the database. That makes this the least forgiving arithmetic in the
// codebase, and the reason these tests exist: a referral clawback bug shipped
// here undetected, and it was worth real money to whoever noticed first.

const CONFIG: LoyaltyConfig = {
  enabled: true,
  redeemRate: 0.5,      // 50c per point
  earnRate: 0.1,        // 1 point per $10
  signupBonus: 10,
  reviewPoints: 5,
  referralPoints: 20,
  minRedeem: 0,
  maxRedeemPct: 50,
  tiers: [],
};

interface Upsert { table: string; row: Record<string, unknown>; opts?: Record<string, unknown> }

/**
 * Minimal stand-in for the postgrest query builder. It records writes so tests
 * can assert on what would have been persisted, and — importantly — it actually
 * APPLIES `eq`/`in` filters rather than returning every queued row.
 *
 * That detail is the whole point. A stub that ignores filters makes these tests
 * unfalsifiable: the first version of this helper returned all rows regardless,
 * so narrowing the query back to ['earn','redeem'] (the original clawback bug)
 * still passed. Filtering for real is what gives the assertions teeth.
 */
function fakeSb(rows: Record<string, unknown>[]) {
  const upserts: Upsert[] = [];
  const deletes: { table: string }[] = [];

  const builder = (table: string) => {
    let filtered = [...rows];
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        // order_id isn't modelled on the queued rows; only filter columns present.
        if (filtered.some(r => col in r)) filtered = filtered.filter(r => r[col] === val);
        return chain;
      },
      in: (col: string, vals: unknown[]) => {
        if (filtered.some(r => col in r)) filtered = filtered.filter(r => vals.includes(r[col]));
        return chain;
      },
      not: () => chain,
      limit: () => chain,
      ilike: () => chain,
      neq: () => chain,
      maybeSingle: () => Promise.resolve({ data: filtered[0] ?? null, error: null }),
      upsert: (row: Record<string, unknown>, opts?: Record<string, unknown>) => {
        upserts.push({ table, row, opts });
        return Promise.resolve({ error: null });
      },
      delete: () => { deletes.push({ table }); return chain; },
      then: (resolve: (v: { data: unknown; error: null }) => unknown) =>
        resolve({ data: filtered, error: null }),
    };
    return chain;
  };

  const sb = { from: builder } as unknown as SupabaseClient;
  return { sb, upserts, deletes };
}

describe('quoteRedemption', () => {
  const balance = [{ points: 100 }]; // 100 points = $50 at 0.5

  it('refuses to redeem for a guest', async () => {
    const { sb } = fakeSb(balance);
    expect(await quoteRedemption(sb, null, 50, 100, CONFIG)).toEqual({ points: 0, discount: 0 });
  });

  it('converts points to dollars at the configured rate', async () => {
    const { sb } = fakeSb(balance);
    // 20 points x $0.50 = $10, and 50% of a $100 order allows up to $50.
    expect(await quoteRedemption(sb, 'u1', 20, 100, CONFIG)).toEqual({ points: 20, discount: 10 });
  });

  it('caps redemption at the configured share of the order', async () => {
    const { sb } = fakeSb(balance);
    // Asking to spend all 100 points ($50) against a $40 order: 50% cap = $20.
    const q = await quoteRedemption(sb, 'u1', 100, 40, CONFIG);
    expect(q.discount).toBeLessThanOrEqual(40 * 0.5);
    expect(q.discount).toBe(20);
    expect(q.points).toBe(40);
  });

  it('never redeems more than the account actually holds', async () => {
    const { sb } = fakeSb([{ points: 6 }]);
    const q = await quoteRedemption(sb, 'u1', 500, 1000, CONFIG);
    expect(q.points).toBeLessThanOrEqual(6);
  });

  it('refuses a request below the configured minimum', async () => {
    const { sb } = fakeSb(balance);
    const cfg = { ...CONFIG, minRedeem: 20 };
    expect(await quoteRedemption(sb, 'u1', 5, 100, cfg)).toEqual({ points: 0, discount: 0 });
  });

  it('ignores negative and fractional requests', async () => {
    const { sb } = fakeSb(balance);
    expect(await quoteRedemption(sb, 'u1', -50, 100, CONFIG)).toEqual({ points: 0, discount: 0 });
    // Fractions floor rather than producing sub-cent discounts.
    const q = await quoteRedemption(sb, 'u1', 10.9, 100, CONFIG);
    expect(Number.isInteger(q.points)).toBe(true);
  });

  it('redeems nothing when the programme is disabled', async () => {
    const { sb } = fakeSb(balance);
    expect(await quoteRedemption(sb, 'u1', 20, 100, { ...CONFIG, enabled: false }))
      .toEqual({ points: 0, discount: 0 });
  });

  it('never produces a discount that exceeds the order', async () => {
    const { sb } = fakeSb([{ points: 10_000 }]);
    const q = await quoteRedemption(sb, 'u1', 10_000, 25, CONFIG);
    expect(q.discount).toBeLessThanOrEqual(25);
  });
});

describe('reverseOrderPoints', () => {
  it('negates the net of the buyer earn and redeem rows', async () => {
    const { sb, upserts } = fakeSb([
      { user_id: 'buyer', points: 30, type: 'earn' },
      { user_id: 'buyer', points: -10, type: 'redeem' },
    ]);
    await reverseOrderPoints(sb, 'order-1');

    const reverse = upserts.find(u => u.row.type === 'reverse');
    expect(reverse).toBeDefined();
    expect(reverse!.row.points).toBe(-20);          // -(30 - 10)
    expect(reverse!.row.user_id).toBe('buyer');
    // Idempotency is what stops a double refund double-reversing.
    expect(reverse!.opts?.onConflict).toBe('order_id,type');
  });

  it('claws back the referrer bonus as its own row', async () => {
    // The regression this suite exists for. A referral bonus belongs to a
    // DIFFERENT account, so it can't ride on the buyer's 'reverse' row — the
    // unique (order_id, type) index permits only one row per type per order.
    const { sb, upserts } = fakeSb([
      { user_id: 'buyer', points: 30, type: 'earn' },
      { user_id: 'referrer', points: 20, type: 'referral' },
    ]);
    await reverseOrderPoints(sb, 'order-2');

    const referralReversal = upserts.find(u => u.row.type === 'reverse_referral');
    expect(referralReversal, 'referrer must be clawed back on refund').toBeDefined();
    expect(referralReversal!.row.points).toBe(-20);
    expect(referralReversal!.row.user_id).toBe('referrer');

    // And it must not be folded into the buyer's reversal.
    const buyerReversal = upserts.find(u => u.row.type === 'reverse');
    expect(buyerReversal!.row.points).toBe(-30);
    expect(buyerReversal!.row.user_id).toBe('buyer');
  });

  it('reverses a referral even when the buyer earned nothing', async () => {
    // A guest checkout earns no points but can still have triggered a referral.
    const { sb, upserts } = fakeSb([{ user_id: 'referrer', points: 20, type: 'referral' }]);
    await reverseOrderPoints(sb, 'order-3');
    expect(upserts.find(u => u.row.type === 'reverse_referral')!.row.points).toBe(-20);
    expect(upserts.find(u => u.row.type === 'reverse')).toBeUndefined();
  });

  it('writes nothing when the order never awarded anything', async () => {
    const { sb, upserts } = fakeSb([]);
    await reverseOrderPoints(sb, 'order-4');
    expect(upserts).toHaveLength(0);
  });

  it('writes nothing when earn and redeem already cancel out', async () => {
    const { sb, upserts } = fakeSb([
      { user_id: 'buyer', points: 15, type: 'earn' },
      { user_id: 'buyer', points: -15, type: 'redeem' },
    ]);
    await reverseOrderPoints(sb, 'order-5');
    expect(upserts.find(u => u.row.type === 'reverse')).toBeUndefined();
  });
});

describe('tierMultiplier', () => {
  const tiered: LoyaltyConfig = {
    ...CONFIG,
    tiers: [{ threshold: 1000, mult: 1.5 }, { threshold: 500, mult: 1.25 }],
  };

  it('returns 1 when no tiers are configured', () => {
    expect(tierMultiplier(99_999, CONFIG)).toBe(1);
  });

  it('picks the highest tier the spend reaches', () => {
    expect(tierMultiplier(499, tiered)).toBe(1);
    expect(tierMultiplier(500, tiered)).toBe(1.25);
    expect(tierMultiplier(999, tiered)).toBe(1.25);
    expect(tierMultiplier(1000, tiered)).toBe(1.5);
    expect(tierMultiplier(5000, tiered)).toBe(1.5);
  });
});
