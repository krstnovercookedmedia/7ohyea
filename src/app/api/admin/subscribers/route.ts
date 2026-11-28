import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { filterSuppressed } from '@/lib/emailSuppression';
import { requirePerm } from '@/lib/admin-auth';
import { sendSubscriberDigest } from '@/lib/subscriberDigest';
import { EMAIL_SHAPE, MAX_EMAIL_LENGTH, IMPORT_CHUNK } from '@/lib/subscriberImport';
import { fetchAllRows } from '@/lib/pagedRows';

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'subscribers')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  // 🔴 `select('*')`, not a named column list, and that is what makes
  // `2026_09_subscriber_source.sql` optional rather than load-bearing. Naming
  // `source` before the migration is applied makes PostgREST reject the whole
  // query, so the Subscribers tab would go blank on a deployment where the SQL
  // had not been run by hand — and it is run by hand, every time. With `*` the
  // column simply arrives or does not, and `r.source` is `undefined` until it
  // does. Same reasoning as the `label_url` write being its own statement.
  //
  // 🔴 PAGED, and `.limit(5000)` was NOT enough. Supabase caps a select at
  // 1000 rows regardless of the limit asked for, so a 1,200-address list came
  // back as 1,000 — and since the total below was `rows.length`, the tab
  // reported the number of rows it had managed to fetch as the size of the
  // list. The owner spotted it: "why does it say only 1000, we have 1200".
  // `total` is the database's own count now, so the screen can never again
  // mistake what it fetched for what exists.
  const all = await fetchAllRows<{ email: string; subscribed_at: string; source?: string }>(
    (from, to) => sb.from('subscribers')
      .select('*', { count: 'exact' })
      .order('subscribed_at', { ascending: false })
      .range(from, to),
  );
  const rows = all.rows;
  const now = Date.now();
  // 🔴 An IMPORTED address is not a new signup. Counting it would have made a
  // 1,193-address import read as "1,193 new this week" on the owner's own
  // dashboard and in the weekly digest email — a number that is simply false,
  // arriving at the one moment somebody is looking at list growth.
  // ⚠️ `!== 'import'` rather than `=== 'signup'`: before the migration every row
  // has no `source` at all, and treating those as imports would zero both
  // counters for the real signups the list already has.
  const signups = rows.filter(r => r.source !== 'import');
  const week = signups.filter(r => now - +new Date(r.subscribed_at) <= 7 * 864e5).length;
  const month = signups.filter(r => now - +new Date(r.subscribed_at) <= 30 * 864e5).length;
  const imported = rows.filter(r => r.source === 'import').length;
  return NextResponse.json({
    subscribers: rows.map(r => ({ email: r.email, subscribed_at: r.subscribed_at, source: r.source })),
    // 🔴 The DATABASE'S count, never `rows.length`. Those two agreeing is what
    // a healthy read looks like; them disagreeing is the whole bug, and
    // reporting the fetched length can only ever hide it.
    total: all.total, week, month, imported,
    // Stated so a future cap announces itself instead of under-reporting. The
    // week/month/imported figures are computed over `rows`, so if this is ever
    // true they are floors rather than counts — which the screen must say.
    truncated: all.truncated,
  });
}

/**
 * Add addresses to the list in bulk (`/admin` → Subscribers → Add subscribers).
 *
 * Jasmin, 2026-09-13: "we have a word doc from kyle for the 2000 extra
 * subscribers but i couldnt seem to find a way to add those". There was no way
 * in at all — the only writer was the public signup form.
 *
 * ⚠️ PUT, because POST on this route already sends the digest. Adding a mode
 * flag to POST would put "email the team a CSV" and "write 500 rows" behind one
 * verb distinguished by a field in the body, which is the shape a mis-typed
 * request turns into the wrong operation.
 */
export async function PUT(req: NextRequest) {
  if (!requirePerm(req, 'subscribers')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { emails?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  // 🔴 Re-validated and re-normalised HERE, not trusted from the client. The
  // admin page parses the paste to show a preview, but a preview is a courtesy;
  // this route is what decides what goes on a list the store sends mail to.
  // Lowercasing in particular has to happen on this side — `subscribers.email`
  // is `unique` and compared case-sensitively, so an un-normalised address
  // creates a SECOND row for one person, who then receives every campaign twice
  // and can only unsubscribe the copy they clicked.
  const asSent = Array.isArray(body.emails)
    ? body.emails.filter((e): e is string => typeof e === 'string')
    : [];
  if (!asSent.length) return NextResponse.json({ error: 'No emails given' }, { status: 400 });
  if (asSent.length > IMPORT_CHUNK) {
    return NextResponse.json({ error: `Too many at once — send up to ${IMPORT_CHUNK} per request.` }, { status: 400 });
  }

  let emails = [...new Set(
    asSent.map(e => e.trim().toLowerCase())
      .filter(e => e.length <= MAX_EMAIL_LENGTH && EMAIL_SHAPE.test(e)),
  )];
  const rejected = asSent.length - emails.length;
  if (!emails.length) return NextResponse.json({ error: 'None of those look like email addresses.', rejected }, { status: 400 });

  const sb = createServiceClient();
  const now = new Date().toISOString();

  // 🔴 SKIP anyone on the suppression list. They unsubscribed, and an import
  // is the owner's paste of an old document — not consent from that person.
  // Re-pasting the same customer list is the ordinary way this screen is used,
  // so without this every import silently re-subscribed everyone who had said
  // no. Counted and returned (`suppressed`), never dropped in silence.
  // A failed read REFUSES: importing blind could re-add exactly those people.
  // (A missing table reads as "nobody suppressed" inside the helper.)
  const supp = await filterSuppressed(emails, sb);
  if (supp.error) {
    return NextResponse.json({ error: `Couldn't check the unsubscribe list, so nothing was added: ${supp.error}` }, { status: 500 });
  }
  const suppressed = supp.skipped.length;
  emails = supp.allowed;
  if (!emails.length) {
    return NextResponse.json({ ok: true, added: 0, existing: 0, rejected, suppressed, needsMigration: false });
  }

  /**
   * 🔴 `ignoreDuplicates`, NOT a plain upsert, and this is the whole reason the
   * import cannot be a call to the same code the signup form uses.
   *
   * `/api/subscribe` upserts `{ email, subscribed_at: now }`, which refreshes
   * the date — correct there, since a re-subscribe IS a fresh act of consent.
   * Here it would rewrite the signup date of every address already on the list
   * to today, silently, for every row the pasted document happens to overlap.
   * That is not recoverable: the original dates are gone, and with them the
   * only record of when anyone actually subscribed.
   *
   * It also makes the response honest. With `ON CONFLICT DO NOTHING`, `.select()`
   * returns only the rows that were really inserted — so "added 812, already on
   * the list 381" is read back from the database rather than assumed from the
   * size of the paste.
   */
  const insert = (withSource: boolean) => sb.from('subscribers').upsert(
    emails.map(email => (withSource
      ? { email, subscribed_at: now, source: 'import' }
      : { email, subscribed_at: now })),
    { onConflict: 'email', ignoreDuplicates: true },
  ).select('email');

  let { data, error } = await insert(true);
  let needsMigration = false;
  // 🔴 The `source` column is optional. `2026_09_subscriber_source.sql` is
  // applied by hand like every migration here, and a feature that is simply
  // broken until somebody remembers to run SQL is a feature that gets reported
  // as broken. PostgREST answers an unknown column with 42703 (and older builds
  // with PGRST204), so the write is retried without it and the screen says the
  // migration is pending — the same shape as the loyalty manual-adjustments
  // route. The cost of running without it is only that imported addresses count
  // as new signups in the two counters.
  if (error && /42703|PGRST204|column .*source/i.test(`${error.code} ${error.message}`)) {
    needsMigration = true;
    ({ data, error } = await insert(false));
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const added = (data || []).length;
  return NextResponse.json({
    ok: true,
    added,
    // Everything the caller sent that is already a subscriber. Worth stating
    // separately from `added`: re-pasting the same document is the ordinary way
    // this feature gets used, and "added 0" on its own reads as a failure.
    existing: emails.length - added,
    rejected,
    // Addresses on the suppression list, skipped (see above).
    suppressed,
    needsMigration,
  });
}

/**
 * Remove subscribers from the list, by email.
 *
 * There was no way to do this at all before, which meant a spam signup or a
 * typo'd address stayed on the list forever and kept counting toward "Total
 * list" — and toward every campaign send.
 *
 * Bounded at 500 per call. The admin UI only ever sends what's on screen, so
 * this is a backstop against a hand-made request rather than the UI's own
 * limit; a delete of the whole table should not be one request away.
 */
export async function DELETE(req: NextRequest) {
  if (!requirePerm(req, 'subscribers')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { emails?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const asSent = Array.isArray(body.emails)
    ? body.emails.filter((e): e is string => typeof e === 'string').map(e => e.trim()).filter(Boolean)
    : [];

  if (!asSent.length) return NextResponse.json({ error: 'No emails given' }, { status: 400 });
  if (asSent.length > 500) {
    return NextResponse.json({ error: 'Too many at once — remove up to 500 per request.' }, { status: 400 });
  }

  // Both the address as sent and its lowercase form. New signups are normalised
  // to lowercase by the subscribe schema, but rows that predate that are stored
  // as typed, and postgrest has no case-insensitive `in`. Matching only the
  // lowercase form would report "removed 0" on a legacy row and leave it on the
  // list; matching only the sent form would miss the reverse.
  const emails = [...new Set([...asSent, ...asSent.map(e => e.toLowerCase())])];

  const sb = createServiceClient();
  // `.select('email')` so the response says what was actually removed, rather
  // than echoing back what was asked for. An address already gone, or stored
  // with different casing than the caller sent, would otherwise be reported as
  // a successful removal.
  const { data, error } = await sb.from('subscribers').delete().in('email', emails).select('email');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, removed: (data || []).length });
}

export async function POST(req: NextRequest) {
  if (!requirePerm(req, 'subscribers')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { period } = await req.json();
  if (period !== 'week' && period !== 'month') return NextResponse.json({ error: 'Invalid period' }, { status: 400 });
  const res = await sendSubscriberDigest(period);
  if (!res.sent) return NextResponse.json({ error: 'No recipient email configured (set ADMIN_EMAIL).' }, { status: 400 });
  return NextResponse.json({ ok: true, count: res.count });
}
