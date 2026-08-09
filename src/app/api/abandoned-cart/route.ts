import { NextRequest, NextResponse } from 'next/server';
import { parseBody, abandonedCartSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase';
import { normalizeEmail } from '@/lib/coupons';

// Saves a customer's in-progress checkout (email + items) so the recovery cron
// can email them if they don't complete the order. Called from the checkout
// step once a valid email is entered. One row per customer (keyed on the
// normalized email); new activity clears any prior "reminded"/"converted" flag
// so a returning shopper is eligible again.
export async function POST(req: NextRequest) {
  const parsed = await parseBody(req, abandonedCartSchema);
  if (!parsed.ok) return parsed.response;
  const { email, items, subtotal } = parsed.data;

  if (!email || typeof email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ ok: false, error: 'invalid email' }, { status: 400 });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ ok: false, error: 'empty cart' }, { status: 400 });
  }

  // Keep only the fields we need — never trust arbitrary client JSON into the DB.
  const cleanItems = items
    .filter((i) => i && typeof i.id === 'string')
    .map((i) => ({ id: i.id, qty: Number(i.qty) || 1, pack: Number(i.pack) || 1 }))
    .slice(0, 50);
  if (cleanItems.length === 0) {
    return NextResponse.json({ ok: false, error: 'empty cart' }, { status: 400 });
  }

  try {
    const sb = createServiceClient();
    await sb.from('abandoned_carts').upsert(
      {
        email: email.trim().slice(0, 200),
        norm_email: normalizeEmail(email),
        items: cleanItems,
        subtotal: Number(subtotal) || 0,
        reminded_at: null,
        converted_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'norm_email' },
    );
  } catch {
    // non-critical
  }
  return NextResponse.json({ ok: true });
}
