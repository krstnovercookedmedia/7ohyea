import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

export async function POST(req: NextRequest) {
  const { code, subtotal } = await req.json().catch(() => ({}));
  if (!code || typeof subtotal !== 'number') {
    return NextResponse.json({ valid: false, error: 'Invalid request' });
  }

  const sb = createServiceClient();
  const { data, error } = await sb
    .from('discount_codes')
    .select('*')
    .eq('code', String(code).toUpperCase().trim())
    .single();

  if (error || !data) return NextResponse.json({ valid: false, error: 'Invalid promo code' });
  if (!data.active) return NextResponse.json({ valid: false, error: 'This code is no longer active' });
  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    return NextResponse.json({ valid: false, error: 'This code has expired' });
  }
  if (data.max_uses !== null && data.uses_count >= data.max_uses) {
    return NextResponse.json({ valid: false, error: 'This code has reached its usage limit' });
  }

  const savings = data.type === 'percent'
    ? Math.round(subtotal * (data.value / 100) * 100) / 100
    : Math.min(Number(data.value), subtotal);

  return NextResponse.json({
    valid: true,
    id: data.id,
    code: data.code,
    type: data.type,
    value: data.value,
    savings,
  });
}
