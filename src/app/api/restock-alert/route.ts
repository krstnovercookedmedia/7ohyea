import { NextRequest, NextResponse } from 'next/server';
import { parseBody, restockAlertSchema } from '@/lib/schemas';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { createServiceClient } from '@/lib/supabase';
import { dbToProduct } from '@/lib/productsServer';
import { productAvailable } from '@/lib/products';
import { reportError } from '@/lib/report';

/**
 * "Notify me when it's back" — records ONE request. See `restockAlert.ts`.
 *
 * Public, so it assumes a hostile caller: rate limited on its own key, the
 * address normalised by the schema, and the product checked against the
 * database rather than trusted from the body — a request for an id that does
 * not exist is refused, or the table becomes a free-text dump.
 *
 * ⚠️ It does NOT subscribe anybody to the newsletter. One email about one
 * product was asked for, and that is all this stores.
 */
export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.restock);
  if (limited) return limited;

  const parsed = await parseBody(req, restockAlertSchema);
  if (!parsed.ok) return parsed.response;
  const { email, product_id } = parsed.data;

  const sb = createServiceClient();

  // `.maybeSingle()`, so "no such product" and "the database is down" are
  // different answers — the /api/blog/[slug] rule.
  const { data: row, error: readErr } = await sb
    .from('products').select('*').eq('id', product_id).eq('active', true).maybeSingle();
  if (readErr) {
    void reportError('restock.read', readErr.message, { detail: { product_id } });
    return NextResponse.json({ error: "We couldn't save that just now. Please try again in a moment." }, { status: 500 });
  }
  if (!row) return NextResponse.json({ error: "That product isn't available." }, { status: 404 });

  // Already buyable: say so rather than storing a request that would be
  // "answered" by the next cron run with an email about a page they are on.
  if (productAvailable(dbToProduct(row))) {
    return NextResponse.json({ ok: true, inStock: true });
  }

  // A plain insert, NOT an upsert: the uniqueness rule is a PARTIAL EXPRESSION
  // index (product, lower(email), pending only), which PostgREST's on_conflict
  // cannot name — the 42P10 the campaign retry button hit. A duplicate is
  // simply "you already asked", which is success from the customer's side.
  const { error } = await sb.from('restock_alerts').insert({ product_id, email });
  if (error && error.code !== '23505') {
    // 42P01: the table does not exist, i.e. the migration was never applied.
    // Named, because PostgREST says only "relation does not exist", which
    // reads as a code fault rather than a step somebody still has to do.
    const migration = error.code === '42P01' ? ' — apply 2026_10_restock_alerts.sql' : '';
    void reportError('restock.insert', `${error.message}${migration}`, { detail: { product_id } });
    return NextResponse.json({ error: "We couldn't save that just now. Please try again in a moment." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
