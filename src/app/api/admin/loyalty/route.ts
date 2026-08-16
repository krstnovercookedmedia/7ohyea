import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm, getSession } from '@/lib/admin-auth';
import {
  LOYALTY_KEYS, settingsFromRows, settingsToRows, validateLoyaltySettings,
} from '@/lib/loyaltyAdmin';

// /admin → Loyalty. Three things:
//   GET  — the current settings plus what the programme has actually cost,
//   PUT  — save the settings (validated; the generic content editor was not),
//   POST — hand points to, or take them from, one customer by hand.

/**
 * How many ledger rows the totals are computed over.
 *
 * PostgREST caps a select at 1000 rows by default, and a silently capped ledger
 * gives a *wrong dollar liability* that looks exactly like a right one — the
 * worst kind of number to put on a dashboard. So the range is asked for
 * explicitly, one row past the cap, and anything over it sets `truncated` so the
 * screen can say the figure is partial instead of quietly understating what the
 * store owes.
 */
const LEDGER_CAP = 20000;

interface LedgerRow {
  id: string; user_id: string; order_id: string | null;
  type: string; points: number; created_at: string;
  ref: string | null; note: string | null; created_by: string | null;
}

/** email + display name per account id, for the ledger and the balances table. */
async function accountDirectory(sb: ReturnType<typeof createServiceClient>) {
  const dir = new Map<string, { email: string; name: string }>();
  const byEmail = new Map<string, string>();
  const { data } = await sb.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data?.users ?? []) {
    const email = u.email ?? '';
    dir.set(u.id, { email, name: (u.user_metadata?.full_name as string) || '' });
    if (email) byEmail.set(email.toLowerCase(), u.id);
  }
  return { dir, byEmail };
}

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'loyalty')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();

  const keys = Object.values(LOYALTY_KEYS);
  const [contentRes, ledger0] = await Promise.all([
    sb.from('site_content').select('key,value').in('key', keys),
    sb.from('loyalty_points')
      .select('id, user_id, order_id, type, points, created_at, ref, note, created_by')
      .order('created_at', { ascending: false })
      .range(0, LEDGER_CAP),
  ]);

  // `note` / `created_by` arrive with 2026_08_loyalty_manual_adjustments.sql,
  // and a committed migration is not an applied one. Rather than failing the
  // whole tab — which would hide the balances and the liability, the half that
  // needs no migration at all — fall back to the columns that have always
  // existed and say what is missing.
  let ledgerRows = (ledger0.data ?? []) as LedgerRow[];
  let needsMigration = false;
  if (ledger0.error) {
    needsMigration = true;
    const fallback = await sb.from('loyalty_points')
      .select('id, user_id, order_id, type, points, created_at, ref')
      .order('created_at', { ascending: false })
      .range(0, LEDGER_CAP);
    if (fallback.error) {
      return NextResponse.json({ error: `Could not read the points ledger: ${fallback.error.message}` }, { status: 500 });
    }
    ledgerRows = (fallback.data ?? []).map(r => ({ ...r, note: null, created_by: null })) as LedgerRow[];
  }

  // A failed settings read is fatal here, deliberately. getLoyaltyConfig treats
  // one as "loyalty is off" so a database blip can't break checkout — but this
  // screen is an EDITOR, and pre-filling a form with "off" that the owner then
  // saves would turn the whole programme off over a transient error.
  if (contentRes.error) {
    return NextResponse.json({ error: `Could not read the loyalty settings: ${contentRes.error.message}` }, { status: 500 });
  }

  const rows: Record<string, string> = {};
  for (const r of contentRes.data ?? []) rows[r.key] = r.value;
  const settings = settingsFromRows(rows);
  const missing = keys.filter(k => !(k in rows));

  const truncated = ledgerRows.length > LEDGER_CAP;
  const counted = truncated ? ledgerRows.slice(0, LEDGER_CAP) : ledgerRows;

  // Balances per account, and totals split by direction. "Issued" and "spent"
  // are both reported because one number can't tell them apart: a balance of
  // zero is either a programme nobody uses or one where everything earned has
  // already been redeemed.
  const balances = new Map<string, number>();
  const byType: Record<string, { points: number; rows: number }> = {};
  let issued = 0, spent = 0;
  for (const r of counted) {
    const pts = Number(r.points) || 0;
    balances.set(r.user_id, (balances.get(r.user_id) ?? 0) + pts);
    const bucket = byType[r.type] ?? (byType[r.type] = { points: 0, rows: 0 });
    bucket.points += pts; bucket.rows += 1;
    if (pts > 0) issued += pts; else spent += -pts;
  }

  // Negative balances are possible in principle (a reversal landing after the
  // points were spent) and must not be netted against other customers' credit:
  // the store still owes those customers, and can't claw the shortfall back from
  // them. Liability is the sum of what is owed, floored at zero per account.
  let outstanding = 0;
  for (const b of balances.values()) outstanding += Math.max(0, b);

  const { dir } = await accountDirectory(sb);

  const top = [...balances.entries()]
    .map(([userId, balance]) => ({
      userId, balance,
      email: dir.get(userId)?.email || '(deleted account)',
      name: dir.get(userId)?.name || '',
    }))
    .filter(m => m.balance !== 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 25);

  // Order numbers for the recent rows, so the ledger says "ORD-1042" rather than
  // a uuid nothing on screen can be matched against.
  const recentRows = counted.slice(0, 40);
  const orderIds = [...new Set(recentRows.map(r => r.order_id).filter((x): x is string => !!x))];
  const orderNumbers = new Map<string, string>();
  if (orderIds.length) {
    const { data } = await sb.from('orders').select('id, order_number').in('id', orderIds);
    for (const o of data ?? []) orderNumbers.set(o.id, o.order_number);
  }

  return NextResponse.json({
    settings,
    // Which keys have no row at all. The form shows the fallback for those, and
    // saying so is the difference between "this is your setting" and "this is
    // what the code falls back to because nobody ever set one".
    missing,
    needsMigration,
    stats: {
      members: [...balances.values()].filter(b => b !== 0).length,
      issued,
      spent,
      outstanding,
      liability: Math.round(outstanding * settings.redeemRate * 100) / 100,
      byType,
      truncated,
    },
    top,
    recent: recentRows.map(r => ({
      id: r.id,
      at: r.created_at,
      type: r.type,
      points: Number(r.points) || 0,
      note: r.note,
      by: r.created_by,
      ref: r.ref,
      orderNumber: r.order_id ? orderNumbers.get(r.order_id) ?? null : null,
      email: dir.get(r.user_id)?.email || '(deleted account)',
      name: dir.get(r.user_id)?.name || '',
    })),
  });
}

export async function PUT(req: NextRequest) {
  if (!requirePerm(req, 'loyalty')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }

  const parsed = validateLoyaltySettings(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const sb = createServiceClient();
  const now = new Date().toISOString();
  const { error } = await sb.from('site_content').upsert(
    settingsToRows(parsed.settings).map(r => ({ ...r, updated_at: now })),
    { onConflict: 'key' },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, settings: parsed.settings });
}

/**
 * Give points to, or take them from, a single customer.
 *
 * Account holders only — the ledger is keyed by auth user id, and a guest has no
 * account for points to sit in. Looked up by email because that is what the
 * owner has in front of them.
 */
export async function POST(req: NextRequest) {
  if (!requirePerm(req, 'loyalty')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { email?: unknown; points?: unknown; note?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }

  const email = String(body.email ?? '').trim().toLowerCase();
  const points = Math.trunc(Number(body.points));
  const note = String(body.note ?? '').trim().slice(0, 300);

  if (!email) return NextResponse.json({ error: 'Which customer? Enter their email address.' }, { status: 400 });
  if (!Number.isFinite(points) || points === 0) {
    return NextResponse.json({ error: 'Enter a number of points — positive to give, negative to take back.' }, { status: 400 });
  }
  if (Math.abs(points) > 100000) return NextResponse.json({ error: 'That is more points than any adjustment should be.' }, { status: 400 });
  // Required, unlike everywhere else a note is optional. An unexplained manual
  // movement of money is the thing this feature most needs to not produce.
  if (!note) return NextResponse.json({ error: 'Say why — this shows in the ledger next to the points.' }, { status: 400 });

  const sb = createServiceClient();
  const { byEmail } = await accountDirectory(sb);
  const userId = byEmail.get(email);
  if (!userId) {
    return NextResponse.json(
      { error: `No account for ${email}. Points can only go to a registered account — guests don’t have one.` },
      { status: 404 },
    );
  }

  const { data: existing, error: readError } = await sb
    .from('loyalty_points').select('points').eq('user_id', userId);
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 });
  const balance = (existing ?? []).reduce((s, r) => s + (Number(r.points) || 0), 0);

  // Refuse rather than clamp. Silently taking "as much as they had" would report
  // success for a deduction that didn't fully happen, and the difference is real
  // money the owner thinks they've clawed back.
  if (points < 0 && balance + points < 0) {
    return NextResponse.json(
      { error: `${email} only has ${balance} point${balance === 1 ? '' : 's'} — you can’t take back ${-points}.` },
      { status: 400 },
    );
  }

  const actor = getSession(req.headers.get('x-admin-key'));
  const { error } = await sb.from('loyalty_points').insert({
    user_id: userId,
    type: 'adjust',
    points,
    // The (user_id, ref) index dedups the order-less award types; a manual
    // adjustment is genuinely repeatable (two goodwill grants to the same person
    // are two grants), so each gets its own ref rather than colliding with the
    // last one. The UI disables the button in flight; a true double-submit shows
    // as two rows in the ledger and is undone with a negative adjustment.
    ref: `adjust:${randomUUID()}`,
    note,
    created_by: actor?.email || 'owner',
  });
  if (error) {
    // The most likely cause by far, and the message PostgREST gives for it
    // ("Could not find the 'note' column … in the schema cache") does not point
    // anywhere useful.
    const missingColumn = /note|created_by|schema cache/i.test(error.message);
    return NextResponse.json({
      error: missingColumn
        ? 'Run supabase/migrations/2026_08_loyalty_manual_adjustments.sql first — the ledger has nowhere to record the reason yet.'
        : error.message,
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true, balance: balance + points });
}
