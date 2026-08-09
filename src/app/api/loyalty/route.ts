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
    return NextResponse.json({ enabled: false, redeemRate: 0.05, earnRate: 1, minRedeem: 0, maxRedeemPct: 100, signedIn: false, balance: 0 });
  }
}
