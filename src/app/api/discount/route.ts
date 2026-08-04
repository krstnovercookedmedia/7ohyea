import { parseBody, discountCheckSchema } from '@/lib/schemas';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { validateDiscount } from '@/lib/coupons';

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.discount);
  if (limited) return limited;

  const parsed = await parseBody(req, discountCheckSchema);
  if (!parsed.ok) return parsed.response;
  const { code, subtotal, token } = parsed.data;
  if (!code || typeof subtotal !== 'number') {
    return NextResponse.json({ valid: false, error: "Something's not right — please refresh and try again." });
  }
  const sb = createServiceClient();
  const result = await validateDiscount(sb, code, subtotal, token);
  return NextResponse.json(result);
}
