import { SupabaseClient } from '@supabase/supabase-js';
import { reportError } from './report';
import { LOYALTY_FALLBACKS as F } from './loyaltyAdmin';
import { fetchAllRows } from './pagedRows';

// Loyalty points — earn on net product spend (only once an order is actually
// paid), redeem at an admin-configurable dollar-per-point rate. Both rates are
// admin-configurable; the return the store actually offers is their product,
// currently 0.02 x $0.50 = 1% back.
// Round 2 adds: refund/cancel clawback, signup / review / referral bonuses,
// redemption guardrails (minimum + max % of order), and VIP earn multipliers.
// Account holders only. Every function here takes a *service-role* client so it
// can read the ledger and site_content past RLS; nothing here trusts the client.

export interface LoyaltyTier { threshold: number; mult: number }

export interface LoyaltyConfig {
  enabled: boolean;
  redeemRate: number;    // dollars per point when redeeming (e.g. 0.5 = 50¢ per point)
  earnRate: number;      // points earned per $1 of net spend (e.g. 0.1 = 1 point per $10)
  signupBonus: number;   // points granted on account creation
  reviewPoints: number;  // points granted when a review is approved
  referralPoints: number;// points granted to a referrer on a referee's 1st paid order
  minRedeem: number;     // fewest points redeemable at once (0 = no minimum)
  maxRedeemPct: number;  // max % of an order points may cover (100 = uncapped)
  tiers: LoyaltyTier[];  // VIP earn multipliers, highest threshold first
}

// Fallbacks for individual rows that are missing or malformed, kept in step with
// 2026_08_loyalty_rates.sql. The return is earnRate x redeemRate: 0.02 x $0.50 =
// 1% back, i.e. $50 spent earns 1 point worth $0.50. Was 0.1 x 0.5 = 5%.
//
// A stale value here does NOT fail loudly — it prices points differently from
// what the site advertises, and writes the wrong number into an append-only
// ledger that a later retry can't correct. That is why they live in
// loyaltyAdmin.ts and are imported rather than re-declared: the admin settings
// screen shows these same numbers for any row that is missing, and a copy that
// drifts from this one would show the owner a rate the store isn't using.
const DEFAULT_RATE = F.redeemRate;  // $ per point when redeeming
const DEFAULT_EARN = F.earnRate;    // points per $1 of net spend

// Returned when site_content can't be read at all. Deliberately disabled rather
// than "defaults": guessing rates would write ledger rows at the wrong value,
// and those are idempotent — a wrong 'earn' row can't be corrected by a later
// retry. Skipping instead leaves the order awardable once the DB is back.
const CONFIG_UNAVAILABLE: LoyaltyConfig = {
  enabled: false, redeemRate: DEFAULT_RATE, earnRate: DEFAULT_EARN, signupBonus: 0,
  reviewPoints: 0, referralPoints: 0, minRedeem: 0, maxRedeemPct: 0, tiers: [],
};

function num(v: string | undefined, fallback: number): number {
  const n = parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : fallback;
}

// Read the admin-configurable settings from site_content. Individual missing
// rows fall back to the defaults above; a failed read disables the feature for
// that request rather than transacting points at guessed rates.
export async function getLoyaltyConfig(sb: SupabaseClient): Promise<LoyaltyConfig> {
  try {
    const { data, error } = await sb
      .from('site_content')
      .select('key,value')
      .in('key', [
        'loyalty_enabled', 'loyalty_redeem_rate', 'loyalty_earn_rate', 'loyalty_signup_bonus',
        'loyalty_review_points', 'loyalty_referral_points', 'loyalty_min_redeem',
        'loyalty_max_redeem_pct', 'loyalty_tier2_threshold', 'loyalty_tier2_mult',
        'loyalty_tier3_threshold', 'loyalty_tier3_mult',
      ]);
    // A postgrest error arrives as a value, not a throw — without this the rows
    // just look "missing" and every field silently falls back to a default.
    if (error) {
      void reportError('loyalty.config', error.message);
      return CONFIG_UNAVAILABLE;
    }

    const map: Record<string, string> = {};
    for (const row of data || []) map[row.key] = row.value;

    const rate = num(map.loyalty_redeem_rate, DEFAULT_RATE);
    // VIP tiers are off by default (threshold 0). Set a tierN_threshold > 0 to
    // enable one. Sorted highest-threshold-first so the first match wins.
    const tiers: LoyaltyTier[] = [
      { threshold: Math.max(0, num(map.loyalty_tier3_threshold, F.tier3Threshold)), mult: Math.max(1, num(map.loyalty_tier3_mult, F.tier3Mult)) },
      { threshold: Math.max(0, num(map.loyalty_tier2_threshold, F.tier2Threshold)), mult: Math.max(1, num(map.loyalty_tier2_mult, F.tier2Mult)) },
    ].filter(t => t.threshold > 0).sort((a, b) => b.threshold - a.threshold);

    const earnRate = num(map.loyalty_earn_rate, DEFAULT_EARN);
    return {
      enabled: (map.loyalty_enabled ?? (F.enabled ? '1' : '0')).trim() === '1',
      redeemRate: rate > 0 ? rate : DEFAULT_RATE,
      earnRate: earnRate > 0 ? earnRate : DEFAULT_EARN,
      signupBonus: Math.max(0, Math.floor(num(map.loyalty_signup_bonus, F.signupBonus))),
      reviewPoints: Math.max(0, Math.floor(num(map.loyalty_review_points, F.reviewPoints))),
      referralPoints: Math.max(0, Math.floor(num(map.loyalty_referral_points, F.referralPoints))),
      minRedeem: Math.max(0, Math.floor(num(map.loyalty_min_redeem, F.minRedeem))),
      maxRedeemPct: Math.min(100, Math.max(0, num(map.loyalty_max_redeem_pct, F.maxRedeemPct))),
      tiers,
    };
  } catch (e) {
    void reportError('loyalty.config', e);
    return CONFIG_UNAVAILABLE;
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

// Lifetime paid *product* spend for an account (excludes shipping/tax and any
// points/promo discounts) — this is what drives the VIP tier.
export async function getLifetimeSpend(sb: SupabaseClient, userId: string): Promise<number> {
  // ⚠️ Paged like every other read of this table. One account holding a
  // thousand paid orders is implausible rather than impossible, and the cap
  // would understate their lifetime spend — dropping them a VIP tier they had
  // earned, silently. Exempting it because the number looks safe is how the
  // guard next door stops covering the shape at all.
  const { rows } = await fetchAllRows<{ subtotal: number; discount_amount: number; points_discount: number }>(
    (from, to) => sb.from('orders')
      .select('subtotal, discount_amount, points_discount, payment_status', { count: 'exact' })
      .eq('user_id', userId)
      .eq('payment_status', 'paid')
      .range(from, to));
  return rows.reduce((sum, o) => {
    const net = (Number(o.subtotal) || 0) - (Number(o.discount_amount) || 0) - (Number(o.points_discount) || 0);
    return sum + Math.max(0, net);
  }, 0);
}

// The earn multiplier for a given lifetime spend (1 if no tier reached).
export function tierMultiplier(spend: number, cfg: LoyaltyConfig): number {
  for (const t of cfg.tiers) if (spend >= t.threshold) return t.mult;
  return 1;
}

// Per-account balance + last activity, for the expiry / win-back crons. Activity
// is the most recent of any ledger entry or any order the account placed —
// earning, redeeming, or ordering all keep an account "active". Accounts with no
// points are omitted (nothing to expire or nudge).
export async function getAccountActivity(sb: SupabaseClient): Promise<Map<string, { balance: number; lastActivity: number }>> {
  const m = new Map<string, { balance: number; lastActivity: number }>();

  // 🔴 BOTH reads are PAGED, and here the 1000-row cap does not merely
  // understate a figure on a screen — it DELETES A CUSTOMER'S BALANCE. This
  // map is what `/api/cron/loyalty-expire` judges inactivity on, so an account
  // whose ledger rows or whose recent order fell past the cap reads as having
  // had no activity for twelve months and is cleared. The customer did nothing
  // wrong, nothing fails, and `loyalty_points` is append-only so the reversal
  // is a row rather than something anyone would notice as a mistake.
  const ledger = await fetchAllRows<{ user_id: string; points: number; created_at: string }>(
    (from, to) => sb.from('loyalty_points')
      .select('user_id, points, created_at', { count: 'exact' }).range(from, to));
  const orders = await fetchAllRows<{ user_id: string; created_at: string }>(
    (from, to) => sb.from('orders')
      .select('user_id, created_at', { count: 'exact' }).not('user_id', 'is', null).range(from, to));

  // 🔴 REFUSES rather than answering with what it managed to read. A partial
  // read here is indistinguishable from a quiet shop, and acting on it expires
  // real balances — so an incomplete answer must not be returned at all. The
  // callers treat an empty map as "nothing to do", which is the safe direction:
  // a skipped run costs a day, a wrong run costs the customer their points.
  if (ledger.error || ledger.truncated || orders.error || orders.truncated) {
    void reportError('loyalty.activity.partial',
      ledger.error || orders.error || 'read was truncated', {
      detail: {
        ledger: { read: ledger.rows.length, total: ledger.total, truncated: ledger.truncated },
        orders: { read: orders.rows.length, total: orders.total, truncated: orders.truncated },
      },
    });
    return m;
  }

  for (const r of ledger.rows) {
    const uid = r.user_id;
    const cur = m.get(uid) || { balance: 0, lastActivity: 0 };
    cur.balance += Number(r.points) || 0;
    const t = new Date(r.created_at).getTime();
    if (t > cur.lastActivity) cur.lastActivity = t;
    m.set(uid, cur);
  }
  for (const o of orders.rows) {
    const cur = m.get(o.user_id);
    if (!cur) continue; // no points → nothing to expire/nudge
    const t = new Date(o.created_at).getTime();
    if (t > cur.lastActivity) cur.lastActivity = t;
  }
  return m;
}

export interface RedemptionQuote {
  points: number;   // whole points actually redeemable
  discount: number; // dollar value of those points
}

// Turn a *requested* number of points into a safe, applied redemption. The
// requested amount is capped to (a) the account's real balance, (b) the max % of
// the order points may cover, and (c) how many points it would take to cover the
// remaining product subtotal. A request below the configured minimum is refused.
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
  if (cfg.minRedeem > 0 && req < cfg.minRedeem) return { points: 0, discount: 0 };

  const balance = await getPointsBalance(sb, userId);
  let points = Math.min(req, balance);
  if (points <= 0) return { points: 0, discount: 0 };

  // Cap the discount to the allowed share of the order, then to the subtotal.
  const redeemableSubtotal = Math.max(0, subtotal) * (cfg.maxRedeemPct / 100);
  const maxBySubtotal = Math.floor(redeemableSubtotal / cfg.redeemRate);
  points = Math.min(points, maxBySubtotal);
  if (points <= 0) return { points: 0, discount: 0 };

  const discount = Math.round(points * cfg.redeemRate * 100) / 100;
  return { points, discount };
}

export interface AwardableOrder {
  id: string;
  user_id?: string | null;
  email?: string | null;
  subtotal?: number | null;
  discount_amount?: number | null;
  points_discount?: number | null;
  points_redeemed?: number | null;
  referral_code?: string | null;
}

// Write the ledger entries for a *paid* order: one 'redeem' row for any points
// spent, one 'earn' row for (net product spend × the account's tier multiplier).
// Idempotent — the unique (order_id, type) index means calling this twice for the
// same order is a no-op. If the order was previously reversed (refunded then
// re-paid), the reversal is cleared first so the original award stands again.
export async function awardOrderPoints(sb: SupabaseClient, order: AwardableOrder): Promise<void> {
  const userId = order.user_id;
  if (!userId) return; // guests don't earn or redeem

  const cfg = await getLoyaltyConfig(sb);
  if (!cfg.enabled) return;

  // Un-reverse: a refunded-then-re-paid order should keep its original points.
  // Clears the referrer's reversal too, so a re-paid order re-credits them.
  await sb.from('loyalty_points').delete().eq('order_id', order.id).in('type', ['reverse', 'reverse_referral']);

  // Record the redemption (points the customer spent on this order).
  const redeemed = Math.max(0, Math.floor(Number(order.points_redeemed) || 0));
  if (redeemed > 0) {
    await sb.from('loyalty_points').upsert(
      { user_id: userId, order_id: order.id, type: 'redeem', points: -redeemed },
      { onConflict: 'order_id,type', ignoreDuplicates: true },
    );
  }

  // Earn on what was actually paid toward product (excludes shipping and tax),
  // multiplied by the account's VIP tier (based on spend *before* this order).
  const netSpend = Math.max(
    0,
    Math.floor((Number(order.subtotal) || 0) - (Number(order.discount_amount) || 0) - (Number(order.points_discount) || 0)),
  );
  if (netSpend > 0) {
    // VIP multiplier only when tiers are configured (skips the spend query when off).
    const mult = cfg.tiers.length
      ? tierMultiplier(Math.max(0, await getLifetimeSpend(sb, userId) - netSpend), cfg)
      : 1;
    const earned = Math.floor(netSpend * cfg.earnRate * mult);
    if (earned > 0) {
      await sb.from('loyalty_points').upsert(
        { user_id: userId, order_id: order.id, type: 'earn', points: earned },
        { onConflict: 'order_id,type', ignoreDuplicates: true },
      );
    }
  }

  // Credit the referrer, if this order used a valid referral code and it's the
  // referee's first paid order. Best-effort — never block the award on it.
  try { await awardReferral(sb, order, cfg); } catch (e) { void reportError('loyalty.referral', e, { detail: { orderId: order.id } }); }
}

// Reverse everything the order awarded when it's refunded or cancelled, so no
// one keeps points for a sale that didn't complete. Two rows, because the points
// can belong to two different accounts:
//   • 'reverse'          — negates the buyer's net earn/redeem,
//   • 'reverse_referral' — negates any bonus paid to the *referrer*.
// Both are idempotent via the unique (order_id, type) index, and both are
// deleted again by awardOrderPoints if the order is later re-paid.
export async function reverseOrderPoints(sb: SupabaseClient, orderId: string): Promise<void> {
  const { data } = await sb
    .from('loyalty_points')
    .select('user_id, points, type')
    .eq('order_id', orderId)
    .in('type', ['earn', 'redeem', 'referral']);
  const rows = data || [];
  if (rows.length === 0) return;

  const net = (of: string[]) => rows
    .filter(r => of.includes(r.type as string))
    .reduce((s, r) => s + (Number(r.points) || 0), 0);

  // Buyer side: the account that earned and/or spent points on this order.
  const buyerRows = rows.filter(r => r.type !== 'referral');
  const buyerNet = net(['earn', 'redeem']);
  if (buyerRows.length > 0 && buyerNet !== 0) {
    await sb.from('loyalty_points').upsert(
      { user_id: buyerRows[0].user_id as string, order_id: orderId, type: 'reverse', points: -buyerNet },
      { onConflict: 'order_id,type', ignoreDuplicates: true },
    );
  }

  // Referrer side: a separate account, hence its own reversal row. The error is
  // logged rather than ignored because a failure here is otherwise invisible —
  // the client returns it instead of throwing, and the caller swallows it — which
  // would leave the referrer quietly holding a bonus for a refunded sale. Needs
  // 'reverse_referral' in loyalty_points_type_check (see the clawback migration).
  const referralRows = rows.filter(r => r.type === 'referral');
  const referralNet = net(['referral']);
  if (referralRows.length > 0 && referralNet !== 0) {
    const { error } = await sb.from('loyalty_points').upsert(
      { user_id: referralRows[0].user_id as string, order_id: orderId, type: 'reverse_referral', points: -referralNet },
      { onConflict: 'order_id,type', ignoreDuplicates: true },
    );
    if (error) void reportError('loyalty.referralClawback', error.message, { detail: { orderId } });
  }
}

// Grant the one-time signup bonus. Idempotent via ref='signup'.
export async function awardSignupBonus(sb: SupabaseClient, userId: string): Promise<void> {
  const cfg = await getLoyaltyConfig(sb);
  if (!cfg.enabled || cfg.signupBonus <= 0) return;
  await sb.from('loyalty_points').upsert(
    { user_id: userId, type: 'signup', ref: 'signup', points: cfg.signupBonus },
    { onConflict: 'user_id,ref', ignoreDuplicates: true },
  );
}

const reviewRef = (reviewId: string) => `review:${reviewId}`;
const reviewReverseRef = (reviewId: string) => `review-reverse:${reviewId}`;

// Grant review points for an approved review. Idempotent via ref='review:<id>'.
export async function awardReviewPoints(sb: SupabaseClient, userId: string, reviewId: string): Promise<void> {
  const cfg = await getLoyaltyConfig(sb);
  if (!cfg.enabled || cfg.reviewPoints <= 0) return;
  // Clear any prior reversal first, so approve → unapprove → approve ends up
  // where a single approve does. Mirrors awardOrderPoints, which un-reverses a
  // refunded-then-re-paid order the same way. Reported rather than ignored: if
  // this fails, the two rows cancel and re-approving pays the reviewer nothing,
  // which looks from the outside exactly like a successful re-approval.
  const { error: unreverseError } = await sb.from('loyalty_points').delete().eq('ref', reviewReverseRef(reviewId));
  if (unreverseError) void reportError('loyalty.reviewUnreverse', unreverseError.message, { detail: { reviewId } });

  await sb.from('loyalty_points').upsert(
    { user_id: userId, type: 'review', ref: reviewRef(reviewId), points: cfg.reviewPoints },
    { onConflict: 'user_id,ref', ignoreDuplicates: true },
  );
}

/**
 * Take back the points a review earned — when it's unapproved, or deleted.
 *
 * Without this, approving a review paid out permanently: unapproving it left the
 * points behind, so a review taken down as spam still cost the store its reward.
 * Deleting the review did the same, and left a ledger row referencing a row that
 * no longer existed.
 *
 * Two details that are easy to get wrong:
 *
 * **It reverses what was actually awarded, not the current setting.** The reward
 * is admin-configurable; if it was 5 points when this review was approved and is
 * 1 today, reversing "1" would leave 4 points paid for a review that isn't
 * published. The original row is the only record of what was really granted.
 *
 * **The reversal needs its own `ref`.** The unique index is `(user_id, ref)`, so
 * reusing `review:<id>` would collide with the row being reversed rather than
 * sitting beside it. A distinct ref also makes the reversal itself idempotent —
 * unapproving twice can't double-subtract.
 *
 * 'reverse_review' must be in loyalty_points_type_check — see
 * 2026_08_loyalty_review_clawback.sql. Without it the upsert is rejected, and the
 * caller treats loyalty as best-effort, so the failure would be invisible.
 */
export async function reverseReviewPoints(sb: SupabaseClient, reviewId: string): Promise<void> {
  const { data } = await sb
    .from('loyalty_points')
    .select('user_id, points')
    .eq('ref', reviewRef(reviewId))
    .maybeSingle();

  const awarded = Number(data?.points) || 0;
  if (!data?.user_id || awarded <= 0) return;   // never awarded; nothing to take back

  // Logged rather than ignored for the same reason as the referral clawback: the
  // client returns errors instead of throwing and the caller swallows them, so a
  // rejected row would silently leave the reviewer holding points for a review
  // that is no longer published.
  const { error } = await sb.from('loyalty_points').upsert(
    { user_id: data.user_id, type: 'reverse_review', ref: reviewReverseRef(reviewId), points: -awarded },
    { onConflict: 'user_id,ref', ignoreDuplicates: true },
  );
  if (error) void reportError('loyalty.reviewClawback', error.message, { detail: { reviewId } });
}

// Credit the referrer for a paid, referred order. Guards: the code must resolve
// to a real account, that account can't be the buyer (no self-referral), and the
// order must be the referee's first paid order (rewards acquisition, not repeat
// buys). Idempotent via ref='referral:<orderId>'.
export async function awardReferral(sb: SupabaseClient, order: AwardableOrder, config?: LoyaltyConfig): Promise<void> {
  const code = (order.referral_code || '').trim().toUpperCase();
  if (!code) return;

  const cfg = config ?? await getLoyaltyConfig(sb);
  if (!cfg.enabled || cfg.referralPoints <= 0) return;

  const { data: ref } = await sb
    .from('loyalty_referral_codes')
    .select('user_id')
    .eq('code', code)
    .maybeSingle();
  const referrerId = ref?.user_id as string | undefined;
  if (!referrerId) return;

  // No self-referral (by account or by email).
  if (referrerId === order.user_id) return;
  const email = (order.email || '').trim().toLowerCase();
  if (email) {
    const { data: refUser } = await sb.auth.admin.getUserById(referrerId);
    if ((refUser?.user?.email || '').toLowerCase() === email) return;
  }

  // First paid order for this buyer only (by email — the referee needn't have an
  // account). If there's an earlier paid order, this isn't an acquisition.
  // 'refunded' counts: such an order definitely reached paid, and leaving it out
  // would let a refund reset the guard, so the same buyer could keep coming back
  // as a fresh "acquisition" under a new code. ('cancelled' is deliberately not
  // counted — an order cancelled before payment shouldn't burn a real referral.)
  if (email) {
    const { data: prior } = await sb
      .from('orders')
      .select('id, created_at')
      .in('payment_status', ['paid', 'refunded'])
      .ilike('email', email)
      .neq('id', order.id)
      .limit(1);
    if (prior && prior.length > 0) return;
  }

  await sb.from('loyalty_points').upsert(
    { user_id: referrerId, order_id: order.id, type: 'referral', ref: `referral:${order.id}`, points: cfg.referralPoints },
    { onConflict: 'user_id,ref', ignoreDuplicates: true },
  );
}

// Get-or-create a stable, shareable referral code for an account.
export async function getOrCreateReferralCode(sb: SupabaseClient, userId: string): Promise<string> {
  const { data: existing } = await sb
    .from('loyalty_referral_codes')
    .select('code')
    .eq('user_id', userId)
    .maybeSingle();
  if (existing?.code) return existing.code as string;

  // Derive a short, readable code and retry on the rare collision.
  for (let i = 0; i < 5; i++) {
    const code = referralCodeFor(userId, i);
    const { error } = await sb
      .from('loyalty_referral_codes')
      .insert({ code, user_id: userId });
    if (!error) return code;
    // Someone else may have created this user's row concurrently — re-read.
    const { data: again } = await sb
      .from('loyalty_referral_codes')
      .select('code')
      .eq('user_id', userId)
      .maybeSingle();
    if (again?.code) return again.code as string;
  }
  // Last resort: a random code (still stored so it's stable thereafter).
  const fallback = 'REF' + Math.random().toString(36).slice(2, 8).toUpperCase();
  await sb.from('loyalty_referral_codes').insert({ code: fallback, user_id: userId });
  return fallback;
}

function referralCodeFor(userId: string, salt: number): string {
  const base = userId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const chunk = base.slice(salt * 2, salt * 2 + 6) || base.slice(0, 6);
  return ('7OH' + chunk).slice(0, 10);
}
