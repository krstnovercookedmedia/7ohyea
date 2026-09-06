import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { MAX_SALE_PCT } from '@/lib/products';

const isAdmin = (req: NextRequest) => requirePerm(req, 'products');

/**
 * 🔴 The one field on this route that is checked server-side, because it is the
 * one that decides what a customer is charged across every pack size at once.
 *
 * The admin form validates and previews before it sends, but the form is not
 * the only way here — this route takes whatever JSON it is given and hands it
 * to Postgres. `sale_percent: 100` would ship the whole product for nothing;
 * `sale_percent: -50` would raise every price by half with a "50% off" badge on
 * the tile. The column has a matching CHECK constraint, so this layer exists to
 * turn that into an error somebody can read rather than a raw Postgres message.
 *
 * Returns an error string, or null when the body is acceptable.
 */
function saleError(fields: Record<string, unknown>): string | null {
  if (!('sale_percent' in fields)) return null;
  const raw = fields.sale_percent;
  if (raw === null || raw === '') { fields.sale_percent = 0; return null; }
  const pct = Number(raw);
  if (!Number.isFinite(pct)) return 'Sale % must be a number.';
  if (pct < 0) return 'Sale % cannot be negative.';
  if (pct > MAX_SALE_PCT) return `Sale % cannot be more than ${MAX_SALE_PCT}.`;
  // Rounded rather than refused: the column is numeric(4,1) and would round it
  // anyway, so refusing would reject a value the database accepts.
  fields.sale_percent = Math.round(pct * 10) / 10;
  return null;
}

export async function GET(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('products').select('*').order('sort_order');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ products: data });
}

export async function POST(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json();
  const bad = saleError(body);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('products').insert(body).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ product: data });
}

export async function PATCH(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id, ...fields } = await req.json();
  const bad = saleError(fields);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('products').update(fields).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ product: data });
}

export async function DELETE(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await req.json();
  const sb = createServiceClient();
  const { error } = await sb.from('products').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
