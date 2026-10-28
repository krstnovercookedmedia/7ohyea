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

/**
 * Normalise `sold_out_packs` before it reaches Postgres.
 *
 * The column is `integer[]`, so a bad value is rejected by the database with a
 * raw type error nobody can act on. This turns that into a readable refusal —
 * and, more usefully, cleans the common shapes a form or a script actually
 * sends: strings ("100"), duplicates, and an unsorted list.
 *
 * ⚠️ A quantity that is not one of the product's pack sizes is NOT an error.
 * The ladder can be edited in the same save, and refusing here would make
 * "rename the 100-pack to 120 and mark it off sale" fail depending on which
 * half of one form the code looked at first. A mark on a size the product does
 * not sell is simply inert.
 */
function soldOutError(fields: Record<string, unknown>): string | null {
  if (!('sold_out_packs' in fields)) return null;
  const raw = fields.sold_out_packs;
  // null and '' both mean "nothing off sale". Stored as an empty array rather
  // than null so the column is never null and readers need no fallback.
  if (raw === null || raw === '' || raw === undefined) { fields.sold_out_packs = []; return null; }
  if (!Array.isArray(raw)) return 'Sold-out pack sizes must be a list of quantities.';
  const out = new Set<number>();
  for (const v of raw) {
    const qty = Number(v);
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) {
      return `"${String(v)}" is not a pack size — it must be a whole number between 1 and 1000.`;
    }
    out.add(qty);
  }
  fields.sold_out_packs = [...out].sort((a, b) => a - b);
  return null;
}

/**
 * `unit` — null (sold by the item) or `{ label, per }` (sold by weight).
 *
 * 🔴 Checked here because a bad value is silent everywhere else: `cleanUnit`
 * drops it on read, so a powder saved with `per: 0` or `per: "10"` would quietly
 * go back to pack labelling on the shop while the admin looked right. The form
 * only ever sends `GRAM_UNIT` or null, but this route takes any JSON.
 */
function unitError(fields: Record<string, unknown>): string | null {
  if (!('unit' in fields)) return null;
  const raw = fields.unit;
  if (raw === null || raw === undefined || raw === '') { fields.unit = null; return null; }
  if (typeof raw !== 'object' || Array.isArray(raw)) return 'Sold-by unit is not valid.';
  const { label, per } = raw as { label?: unknown; per?: unknown };
  if (typeof label !== 'string' || !label.trim() || label.trim().length > 8) {
    return 'Sold-by unit needs a short label, like "g".';
  }
  const n = Number(per);
  if (!Number.isInteger(n) || n < 1 || n > 1000) return 'Sold-by unit has an invalid divisor.';
  fields.unit = { label: label.trim(), per: n };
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
  const bad = saleError(body) || soldOutError(body) || unitError(body);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('products').insert(body).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ product: data });
}

/**
 * Write a whole new shop order in one request.
 *
 * One PATCH per row would be up to 25 round trips for a single click of an
 * arrow — the first move has to renumber the entire catalogue, because every
 * product currently sits on `sort_order: 0`. Sending the intended order instead
 * makes it one request whatever it renumbers.
 *
 * ⚠️ Applied row by row, so a failure part-way leaves a partly-renumbered
 * catalogue. That is reported rather than hidden, and the panel reloads from
 * the database afterwards so the owner sees the real order rather than the one
 * they asked for. Proportionate for a cosmetic ordering; a transaction would
 * mean a `security definer` function and the grant rules that come with it.
 */
async function reorder(ids: unknown): Promise<NextResponse> {
  if (!Array.isArray(ids)) return NextResponse.json({ error: 'Reorder needs a list of product IDs.' }, { status: 400 });
  const clean = ids.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map(s => s.trim());
  if (!clean.length) return NextResponse.json({ error: 'Nothing to reorder.' }, { status: 400 });
  if (clean.length > 1000) return NextResponse.json({ error: 'Too many products in one reorder.' }, { status: 400 });
  // A repeated id would give two products the same position and quietly drop
  // one of them out of the order the owner arranged.
  if (new Set(clean).size !== clean.length) {
    return NextResponse.json({ error: 'The same product appears twice in that order.' }, { status: 400 });
  }

  const sb = createServiceClient();
  for (let i = 0; i < clean.length; i++) {
    const { error } = await sb.from('products').update({ sort_order: i }).eq('id', clean[i]);
    if (error) {
      return NextResponse.json(
        { error: `Could not save the new order (stopped at "${clean[i]}": ${error.message}).`, updated: i },
        { status: 500 },
      );
    }
  }
  return NextResponse.json({ ok: true, updated: clean.length });
}

export async function PATCH(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json();
  if ('reorder' in (body ?? {})) return reorder(body.reorder);

  const { id, ...fields } = body;
  const bad = saleError(fields) || soldOutError(fields) || unitError(fields);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  const sb = createServiceClient();
  // 🔴 maybeSingle, not single. `single()` reports "no rows" as an error, so a
  // PATCH whose id matched nothing came back as the raw PostgREST string
  // "JSON object requested, multiple (or no) rows returned" with a 500 — which
  // is what the owner saw as "it won't let me save" after editing the Product
  // ID field. The id is the WHERE key here and is never written, so renaming a
  // product could only ever fail; the editor now locks it after creation, and
  // this says something readable if anything else ever misses.
  // Same rule as /api/blog/[slug]: an empty result and a broken database are
  // different answers and must not share a message.
  const { data, error } = await sb.from('products').update(fields).eq('id', id).select().maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) {
    return NextResponse.json({
      error: `No product has the ID "${id}", so nothing was saved. A product's ID is fixed once it exists — `
        + 'to sell something new, add a new product rather than renaming an old one.',
    }, { status: 404 });
  }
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
