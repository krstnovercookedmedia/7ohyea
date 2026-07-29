import { SupabaseClient } from '@supabase/supabase-js';

// Loyalty points — earn 1 point per $1 of net product spend (only once an order
// is actually paid), redeem at an admin-configurable dollar-per-point rate.
// Account holders only. Every function here takes a *service-role* client so it
// can read the ledger and site_content past RLS; nothing here trusts the client.

export interface LoyaltyConfig {
  enabled: boolean;
  redeemRate: number; // dollars per point (e.g. 0.05 = 5¢ per point)
}

const DEFAULT_RATE = 0.05;

// Read the admin-configurable settings from site_content. Falls back to the
// defaults (enabled, 5¢/point) if the rows are missing or malformed, so the
// feature degrades gracefully rather than breaking checkout.
export async function getLoyaltyConfig(sb: SupabaseClient): Promise<LoyaltyConfig> {
  try {
    const { data } = await sb
      .from('site_content')
      .select('key,value')
      .in('key', ['loyalty_enabled', 'loyalty_redeem_rate']);
    const map: Record<string, string> = {};
    for (const row of data || []) map[row.key] = row.value;
    const enabled = (map.loyalty_enabled ?? '1').trim() === '1';
    const rate = parseFloat(map.loyalty_redeem_rate ?? String(DEFAULT_RATE));
    return { enabled, redeemRate: Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_RATE };
  } catch {
    return { enabled: true, redeemRate: DEFAULT_RATE };
  }
}

// Resolve the account id from a Supabase access token, or null if there's no
// token / it's invalid. This is what makes the feature account-holders-only.
export async function resolveUserId(sb: SupabaseClient, token?: string | null): Promise<string | null> {
  if (!token) return null;
  try {
    const { data } = await sb.auth.getUser(token);
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

// Current balance = sum of every ledger row (earns positive, redeems negative).
export async function getPointsBalance(sb: SupabaseClient, userId: string): Promise<number> {
  const { data } = await sb.from('loyalty_points').select('points').eq('user_id', userId);
  return (data || []).reduce((sum, row) => sum + (Number(row.points) || 0), 0);
}

export interface RedemptionQuote {
  points: number;   // whole points actually redeemable
  discount: number; // dollar value of those points
}

// Turn a *requested* number of points into a safe, applied redemption. The
// requested amount is capped to (a) the account's real balance and (b) how many
// points it would take to cover the remaining product subtotal — you can never
// redeem more than you have, or discount more than the order is worth.
export async function quoteRedemption(
  sb: SupabaseClient,
  userId: string | null,
  requestedPoints: number,
  subtotal: number,
  config?: LoyaltyConfig,
): Promise<RedemptionQuote> {
  const req = Math.floor(Number(requestedPoints) || 0);
  if (!userId || req <= 0) return { points: 0, discount: 0 };

  const cfg = config ?? await getLoyaltyConfig(sb);
  if (!cfg.enabled || cfg.redeemRate <= 0) return { points: 0, discount: 0 };

  const balance = await getPointsBalance(sb, userId);
  let points = Math.min(req, balance);
  if (points <= 0) return { points: 0, discount: 0 };

  // Don't let the discount exceed the product subtotal.
  const maxBySubtotal = Math.floor(Math.max(0, subtotal) / cfg.redeemRate);
  points = Math.min(points, maxBySubtotal);
  if (points <= 0) return { points: 0, discount: 0 };

  const discount = Math.round(points * cfg.redeemRate * 100) / 100;
  return { points, discount };
}

export interface AwardableOrder {
  id: string;
  user_id?: string | null;
  subtotal?: number | null;
  discount_amount?: number | null;
  points_discount?: number | null;
  points_redeemed?: number | null;
}

// Write the ledger entries for a *paid* order: one 'redeem' row for any points
// spent, one 'earn' row for 1 point per $1 of net product spend (subtotal minus
// both the promo and points discounts). Idempotent — the unique (order_id, type)
// index means calling this twice for the same order is a no-op.
export async function awardOrderPoints(sb: SupabaseClient, order: AwardableOrder): Promise<void> {
  const userId = order.user_id;
  if (!userId) return; // guests don't earn or redeem

  const cfg = await getLoyaltyConfig(sb);
  if (!cfg.enabled) return;

  // Record the redemption (points the customer spent on this order).
  const redeemed = Math.max(0, Math.floor(Number(order.points_redeemed) || 0));
  if (redeemed > 0) {
    await sb.from('loyalty_points').upsert(
      { user_id: userId, order_id: order.id, type: 'redeem', points: -redeemed },
      { onConflict: 'order_id,type', ignoreDuplicates: true },
    );
  }

  // Earn on what was actually paid toward product (excludes shipping and tax).
  const netSpend = Math.max(
    0,
    Math.floor((Number(order.subtotal) || 0) - (Number(order.discount_amount) || 0) - (Number(order.points_discount) || 0)),
  );
  if (netSpend > 0) {
    await sb.from('loyalty_points').upsert(
      { user_id: userId, order_id: order.id, type: 'earn', points: netSpend },
      { onConflict: 'order_id,type', ignoreDuplicates: true },
    );
  }
}
