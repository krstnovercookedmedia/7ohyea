import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';

// The admin view of the `inquiries` table — wholesale quotes, partner
// applications and contact-form messages, all three of which POST to
// /api/contact.
//
// Until this route existed the table was written and never read: nothing in the
// admin panel selected from it, so every one of those submissions depended
// entirely on the notification email to ADMIN_EMAIL reaching someone. If that
// email bounced, was unset, or landed in spam, a wholesale enquiry was gone with
// no trace anyone would ever look at — the row was sitting here the whole time.
//
// Gated on the existing 'messages' permission rather than a new section: these
// ARE customer messages, just arriving through a form instead of the chat
// widget, and permissions are baked into the session token at login, so a new
// section would be invisible to every already-signed-in admin until they were
// re-granted it and signed out and in again.

export const dynamic = 'force-dynamic';

// Enough to cover months of a small store's volume in one load, and small
// enough to stay a single fast query. The list is client-side searched, so a cap
// that quietly hid older rows would be worse than a visible one — the response
// carries `capped` so the UI can say so.
const LIMIT = 300;

const COLUMNS = 'id, type, name, email, subject, message, read, created_at';

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'messages')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sb = createServiceClient();

  // `?unread=1` — just the count, for the sidebar badge. The admin panel polls
  // that from whichever tab is open, so it must not drag 300 rows of message
  // bodies down the wire every 15 seconds.
  if (new URL(req.url).searchParams.get('unread') === '1') {
    const { count, error: countError } = await sb
      .from('inquiries')
      .select('id', { count: 'exact', head: true })
      .eq('read', false);
    if (countError) return NextResponse.json({ error: countError.message, unread: 0 });
    return NextResponse.json({ unread: count ?? 0 });
  }

  const { data, error } = await sb
    .from('inquiries')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(LIMIT);

  if (error) {
    // Deliberately a 200 with an `error`: the admin UI distinguishes "nothing
    // has come in" from "this list could not be loaded", and it can only do
    // that if the message reaches it. An empty list rendered as success is the
    // exact failure this whole route exists to fix.
    return NextResponse.json({ error: error.message, inquiries: [] });
  }

  const inquiries = data ?? [];
  return NextResponse.json({ inquiries, capped: inquiries.length >= LIMIT, limit: LIMIT });
}

// Mark read / unread. Read state is the only thing an admin changes here —
// there is no reply-in-place, because the reply goes out from a real mailbox to
// the address on the enquiry.
export async function PATCH(req: NextRequest) {
  if (!requirePerm(req, 'messages')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { id?: unknown; read?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  const sb = createServiceClient();
  const { error } = await sb.from('inquiries').update({ read: body.read !== false }).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

// Spam arrives at any public form, and a list you can't clear stops being read.
// Single id only — no "delete all", which on a list that also holds real
// wholesale enquiries is one misclick away from unrecoverable.
export async function DELETE(req: NextRequest) {
  if (!requirePerm(req, 'messages')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const id = new URL(req.url).searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  const sb = createServiceClient();
  const { error } = await sb.from('inquiries').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
