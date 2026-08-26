import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { sendSubscriberDigest } from '@/lib/subscriberDigest';

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'subscribers')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  const { data } = await sb.from('subscribers').select('email, subscribed_at').order('subscribed_at', { ascending: false }).limit(5000);
  const rows = data || [];
  const now = Date.now();
  const week = rows.filter(r => now - +new Date(r.subscribed_at) <= 7 * 864e5).length;
  const month = rows.filter(r => now - +new Date(r.subscribed_at) <= 30 * 864e5).length;
  return NextResponse.json({ subscribers: rows, total: rows.length, week, month });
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
