import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';

// The chat widget's settings, stored as rows in `site_content`.
//
// This used to be the generic site_content editor behind /admin → Page content,
// which is why it is called `content` and why it accepted any key. That tab was
// removed (owner's call, 2026-08-18) and the ONLY caller left is the chat
// settings panel inside the Messages tab, so both the permission and the set of
// writable keys narrow to match:
//
//   • the guard is 'messages', not the retired 'content' section. Leaving it on
//     'content' would have meant a permission that no longer maps to any tab —
//     ungrantable in the Users screen, so nobody but the owner could ever save
//     chat settings again.
//
//   • PUT accepts only the six chat_* keys. It previously took {key, value} for
//     anything, which after this change would have let anyone with Messages
//     rewrite the homepage headline — a wider grant than the tab they can see.
//     The loyalty settings live in site_content too, and are written by
//     /api/admin/loyalty with real validation; this route must not be a way
//     around it.
//
// Anything else that ever needs a site_content row should get its own route with
// its own validation, not a `key` parameter here.
const CHAT_KEYS = new Set([
  'chat_autoreply_enabled',
  'chat_autoreply_message',
  'chat_online',
  'chat_expectation',
  'chat_faqs',
  'chat_canned',
]);

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'messages')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  // Reads stay unfiltered: the caller picks the chat_* keys it wants out of the
  // map, and narrowing a read of admin-only, non-secret settings buys nothing
  // while risking a silently empty panel if a key is ever renamed.
  const { data, error } = await sb.from('site_content').select('key,value');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const content: Record<string, string> = {};
  for (const row of data || []) content[row.key] = row.value;
  return NextResponse.json({ content });
}

export async function PUT(req: NextRequest) {
  if (!requirePerm(req, 'messages')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { key?: unknown; value?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }

  const key = String(body.key ?? '');
  if (!CHAT_KEYS.has(key)) {
    return NextResponse.json({ error: 'That setting is not editable here.' }, { status: 400 });
  }

  const sb = createServiceClient();
  const { error } = await sb
    .from('site_content')
    .upsert({ key, value: String(body.value ?? ''), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
