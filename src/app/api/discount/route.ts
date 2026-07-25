import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { normalizeEmail } from '@/lib/coupons';

export async function POST(req: NextRequest) {
  const { code, subtotal, token } = await req.json().catch(() => ({}));
  if (!code || typeof subtotal !== 'number') {
    return NextResponse.json({ valid: false, error: "Something's not right — please refresh and try again." });
  }

  const sb = createServiceClient();
  const { data, error } = await sb
    .from('discount_codes')
    .select('*')
    .eq('code', String(code).toUpperCase().trim())
    .single();

  if (error || !data) return NextResponse.json({ valid: false, error: "That code doesn't look right." });
  if (!data.active) return NextResponse.json({ valid: false, error: "That code isn't active anymore." });
  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    return NextResponse.json({ valid: false, error: "That code has expired." });
  }
  if (data.max_uses !== null && data.uses_count >= data.max_uses) {
    return NextResponse.json({ valid: false, error: "That code has been used up." });
  }
  if (data.min_order && subtotal < Number(data.min_order)) {
    return NextResponse.json({ valid: false, error: `Add a little more — this code works on orders over $${Number(data.min_order).toFixed(2)}.` });
  }

  // Per-account enforcement — keyed to the signed-in account and a normalized
  // email, so changing your name (or a letter/dot in your email) can't reuse it.
  const loginRequired = data.login_required !== false; // default true
  let userId: string | null = null;
  let userEmail = '';
  if (token) {
    const { data: u } = await sb.auth.getUser(token);
    if (u?.user) { userId = u.user.id; userEmail = u.user.email || ''; }
  }
  if (loginRequired && !userId) {
    return NextResponse.json({ valid: false, error: "Please sign in to use this code." });
  }
  if (userId || userEmail) {
    const norm = normalizeEmail(userEmail);
    const { data: reds } = await sb.from('coupon_redemptions').select('user_id, norm_email').eq('code', data.code);
    const used = (reds || []).filter(r => (userId && r.user_id === userId) || (norm && r.norm_email === norm)).length;
    const limit = data.per_account_limit ?? 1;
    if (used >= limit) return NextResponse.json({ valid: false, error: "You've already used this code." });
  }

  const savings = data.type === 'percent'
    ? Math.round(subtotal * (data.value / 100) * 100) / 100
    : Math.min(Number(data.value), subtotal);

  return NextResponse.json({ valid: true, id: data.id, code: data.code, type: data.type, value: data.value, savings });
}
