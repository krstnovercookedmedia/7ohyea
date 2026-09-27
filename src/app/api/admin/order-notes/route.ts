import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm, getSession } from '@/lib/admin-auth';
import { fetchAllRows } from '@/lib/pagedRows';
import { reportError } from '@/lib/report';

/**
 * Private staff notes on an order — "a place for me to add notes to orders that
 * only I can see" (owner via the client, 2026-09-27).
 *
 * 🔴 **`order_notes` is a SEPARATE TABLE and that is the whole feature.** A
 * column on `orders` cannot be private: `orders_select_own` grants a signed-in
 * customer SELECT on their own row, RLS is row-level rather than column-level,
 * and `src/app/account/page.tsx` reads `.from('orders').select('*')` through
 * the browser's own client — so the note would travel to the person it is
 * about. `order_notes` has RLS on with no policy, so anon and authenticated
 * read nothing at all and this route (service key, `orders` permission) is the
 * only way in or out. See `2026_09_order_staff_notes.sql`.
 *
 * ⚠️ **NOT `orders.notes`**, which is the CUSTOMER's checkout note and is shown
 * back to them and printed in their confirmation email. Different field,
 * different audience, rendered in a different block.
 *
 * ⚠️ The migration is applied by hand like every other one here, so both
 * handlers answer `needsMigration` rather than an error. A note box that
 * silently refuses to save is reported as the admin being broken; one that says
 * "run the SQL" is actionable.
 */

export const dynamic = 'force-dynamic';

/** Long enough for a real instruction, short enough that nothing has to scroll. */
export const MAX_NOTE = 2000;

interface NoteRow {
  order_id: string;
  note: string;
  updated_by: string | null;
  updated_at: string;
}

/**
 * PostgREST's code for "relation does not exist" — i.e. the migration has not
 * been run. Matched on the code rather than the message, which is prose and has
 * been reworded by Supabase before.
 */
const NO_TABLE = '42P01';
const missingTable = (e: { code?: string; message?: string } | null) =>
  e?.code === NO_TABLE ||
  (/order_notes/.test(e?.message || '') && /does not exist/i.test(e?.message || ''));

/**
 * Every note, keyed by order id.
 *
 * 🔴 **Paged**, because a plain select is silently capped at 1000 rows and the
 * failure would be invisible in the worst way: the notes on the OLDEST orders
 * would simply stop appearing, and an empty box reads as "I never wrote one
 * here" rather than "this was not loaded". Same reasoning as `pagedRows.ts`
 * itself, which exists because a campaign was sent to 1000 of 1200 people and
 * reported 100% success.
 *
 * The whole table in one request rather than one fetch per expanded row: it is
 * small (only orders somebody bothered to annotate), and it is what lets the
 * collapsed table mark WHICH orders carry a note — the reason to keep notes at
 * all is being able to find them again.
 */
export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'orders')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const sb = createServiceClient();
  const all = await fetchAllRows<NoteRow>(
    (from, to) => sb.from('order_notes')
      .select('order_id,note,updated_by,updated_at', { count: 'exact' })
      .range(from, to),
  );

  if (all.error) {
    // A table that does not exist yet is a setup state, not a fault — it must
    // not fill `error_log` with a row per page load.
    if (missingTable({ message: all.error })) {
      return NextResponse.json({ notes: {}, needsMigration: true, truncated: false });
    }
    void reportError('admin.order_notes.read', all.error, { alert: false });
    // 🔴 A 500, never an empty set. "You have written no notes" is the wrong
    // answer to "I could not read your notes", and it is the answer that gets
    // acted on — the owner re-types a note that is already there, or concludes
    // the feature lost their work. Same empty-vs-broken rule as `dbFallback.ts`.
    return NextResponse.json({ error: all.error }, { status: 500 });
  }

  const notes: Record<string, NoteRow> = {};
  for (const r of all.rows) notes[r.order_id] = r;
  // `truncated` travels so a capped read can never be presented as a whole one.
  return NextResponse.json({ notes, truncated: all.truncated, needsMigration: false });
}

/**
 * Write or clear one order's note.
 *
 * ⚠️ **A blank note DELETES the row rather than storing `''`.** Two spellings
 * of "no note" is how a marker on the orders table starts pointing at orders
 * with nothing in them — the same shape as the `undefined`-vs-`null` trap the
 * product editor's clearable fields already record.
 */
export async function PUT(req: NextRequest) {
  if (!requirePerm(req, 'orders')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const orderId = String(body?.orderId || '').trim();
  if (!orderId) return NextResponse.json({ error: 'Missing order' }, { status: 400 });
  const note = String(body?.note ?? '').trim().slice(0, MAX_NOTE);

  // Who wrote it. The owner and developer logins carry the literal words
  // 'owner' / 'developer' as their email — there is no `admin_users` row behind
  // either — and that is a truthful answer here, so it is stored as-is.
  const who = getSession(req.headers.get('x-admin-key'))?.email || null;

  const sb = createServiceClient();

  if (!note) {
    const { error } = await sb.from('order_notes').delete().eq('order_id', orderId);
    if (error) {
      if (missingTable(error)) return NextResponse.json({ needsMigration: true }, { status: 200 });
      void reportError('admin.order_notes.write', error.message, { detail: { orderId, clearing: true } });
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, note: null });
  }

  // Upsert on the primary key: one note per order, edited in place. `select()`
  // so the response carries the stored row — the panel renders `updated_at`
  // from it rather than guessing the clock, which is what stops a save looking
  // like it worked when the row is not what is on screen.
  const { data, error } = await sb.from('order_notes')
    .upsert({ order_id: orderId, note, updated_by: who, updated_at: new Date().toISOString() },
      { onConflict: 'order_id' })
    .select('order_id,note,updated_by,updated_at')
    .single();

  if (error) {
    if (missingTable(error)) return NextResponse.json({ needsMigration: true }, { status: 200 });
    void reportError('admin.order_notes.write', error.message, { detail: { orderId } });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, note: data });
}
