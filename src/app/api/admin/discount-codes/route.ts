import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { cleanProductIds } from '@/lib/couponScope';

/**
 * Normalise the product scope on the way in.
 *
 * Ids are lower-cased and de-duplicated here, not just in the browser, because
 * this decides money: `eligibleSubtotal` matches case-insensitively, and a
 * stored `Mojito-15` that never matches would silently make a code refuse every
 * cart. Absent stays absent — only a value that was sent is rewritten, so a
 * PATCH that does not mention the field cannot blank it.
 */
function withCleanScope(body: Record<string, unknown>): Record<string, unknown> {
  if (!('product_ids' in body)) return body;
  return { ...body, product_ids: cleanProductIds(body.product_ids) };
}

const auth = (req: NextRequest) => requirePerm(req, 'promotions');

export async function GET(req: NextRequest) {
  if (!auth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('discount_codes').select('*').order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ codes: data });
}

export async function POST(req: NextRequest) {
  if (!auth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json();
  const code = withCleanScope({ ...body, code: String(body.code || '').toUpperCase().trim() });
  const sb = createServiceClient();
  const { data, error } = await sb.from('discount_codes').insert(code).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ code: data });
}

export async function PATCH(req: NextRequest) {
  if (!auth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id, ...fields } = await req.json();
  // 🔴 A code is NEVER renamed, and this is the rule rather than the form
  // hiding a field. `coupon_redemptions` files each redemption under the code's
  // TEXT, with no foreign key — so renaming a live code orphans every record of
  // who has used it: the per-account limit silently stops applying and anyone
  // who already redeemed it can redeem it again. Same reasoning as a product's
  // id being fixed after creation, and the same reason the order-delete route
  // re-checks its own rule instead of trusting the button.
  //
  // Dropped quietly rather than refused: the panel never sends it, so a request
  // that does is either an old client or someone poking at the API, and
  // neither is worth failing an otherwise valid edit over.
  delete (fields as Record<string, unknown>).code;
  // Likewise the counter — it is the store's own record of how many times the
  // code has been redeemed, not an editable field.
  delete (fields as Record<string, unknown>).uses_count;
  const sb = createServiceClient();
  const { data, error } = await sb.from('discount_codes').update(withCleanScope(fields)).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ code: data });
}

export async function DELETE(req: NextRequest) {
  if (!auth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await req.json();
  const sb = createServiceClient();
  const { error } = await sb.from('discount_codes').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
