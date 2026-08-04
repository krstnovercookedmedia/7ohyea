import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { validateDiscount } from '@/lib/coupons';

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.discount);
  if (limited) return limited;

  const { code, subtotal, token } = await req.json().catch(() => ({}));
  if (!code || typeof subtotal !== 'number') {
    return NextResponse.json({ valid: false, error: "Something's not right — please refresh and try again." });
  }
  const sb = createServiceClient();
  const result = await validateDiscount(sb, code, subtotal, token);
  return NextResponse.json(result);
}
