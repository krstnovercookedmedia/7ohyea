import { NextRequest, NextResponse } from 'next/server';
import { parseBody, loyaltySchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase';
import {
  getLoyaltyConfig, resolveUserId, getPointsBalance, getLifetimeSpend,
  tierMultiplier, getOrCreateReferralCode,
} from '@/lib/loyalty';

// Reads the loyalty config + the caller's balance, tier, referral code and
// recent history for a given access token. force-dynamic: everything here is
// per-request and must never be cached.
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseBody(req, loyaltySchema);
    if (!parsed.ok) return parsed.response;
    const { token, detail } = parsed.data;
    const sb = createServiceClient();
    const cfg = await getLoyaltyConfig(sb);
    const userId = await resolveUserId(sb, token);

    // Base payload — enough for the cart's redemption UI.
    const base = {
      enabled: cfg.enabled,
      redeemRate: cfg.redeemRate,
      earnRate: cfg.earnRate,
      // The product page's review form tells the customer what a review is
      // worth, so it reads the number from config rather than hardcoding it —
      // changing it in /admin changes the promise on the page.
      reviewPoints: cfg.reviewPoints,
      minRedeem: cfg.minRedeem,
      maxRedeemPct: cfg.maxRedeemPct,
      signedIn: !!userId,
      balance: 0,
    };
    if (!userId) return NextResponse.json(base);

    base.balance = await getPointsBalance(sb, userId);

    // Richer fields for the account page (skipped on the cart to stay light).
    if (!detail) return NextResponse.json(base);

    const spend = await getLifetimeSpend(sb, userId);
    const mult = tierMultiplier(spend, cfg);
    // The next tier the customer hasn't yet reached (for a progress nudge).
    const ahead = cfg.tiers.filter(t => spend < t.threshold).sort((a, b) => a.threshold - b.threshold)[0];
    const referralCode = await getOrCreateReferralCode(sb, userId);
    const { data: history } = await sb
      .from('loyalty_points')
      .select('type, points, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(12);

    return NextResponse.json({
      ...base,
      referralPoints: cfg.referralPoints,
      spend,
      tierMult: mult,
      nextTierAt: ahead?.threshold ?? null,
      nextTierMult: ahead?.mult ?? null,
      referralCode,
      history: history ?? [],
    });
  } catch {
    // enabled:false hides every loyalty surface, so these are never displayed —
    // but 0.05 and 1 are neither the current rates nor any past ones, and a
    // stale fallback is exactly how the cart came to promise ten times the real
    // earn rate. Kept in step with src/lib/loyalty.ts.
    return NextResponse.json({ enabled: false, redeemRate: 0.5, earnRate: 0.02, reviewPoints: 0, minRedeem: 0, maxRedeemPct: 100, signedIn: false, balance: 0 });
  }
}
