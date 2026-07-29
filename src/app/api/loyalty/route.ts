import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { getLoyaltyConfig, resolveUserId, getPointsBalance } from '@/lib/loyalty';

// Reads the loyalty config + the caller's balance for a given access token.
// force-dynamic: the balance is per-request and must never be cached.
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { token } = await req.json().catch(() => ({}));
    const sb = createServiceClient();
    const cfg = await getLoyaltyConfig(sb);
    const userId = await resolveUserId(sb, token);
    const balance = userId ? await getPointsBalance(sb, userId) : 0;
    return NextResponse.json({
      enabled: cfg.enabled,
      redeemRate: cfg.redeemRate,
      signedIn: !!userId,
      balance,
    });
  } catch {
    return NextResponse.json({ enabled: false, redeemRate: 0.05, signedIn: false, balance: 0 });
  }
}
