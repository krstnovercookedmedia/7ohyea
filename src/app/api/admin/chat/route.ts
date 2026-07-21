import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { isAdminKey } from '@/lib/admin-auth';

// GET — list conversations, or (?c=<id>) load one thread and mark it read.
export async function GET(req: NextRequest) {
  if (!isAdminKey(req.headers.get('x-admin-key'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const sb = createServiceClient();
  const convId = req.nextUrl.searchParams.get('c');

  if (convId) {
    const { data: messages } = await sb.from('chat_messages')
      .select('id, sender, body, created_at')
      .eq('conversation_id', convId).order('created_at');
    await sb.from('chat_conversations').update({ admin_unread: 0 }).eq('id', convId);
    const { data: conversation } = await sb.from('chat_conversations').select('*').eq('id', convId).single();

    // Order-linking: pull this visitor's order history by email (best-effort).
    let orders: unknown[] = [];
    if (conversation?.email) {
      const { data: od } = await sb.from('orders')
        .select('order_number, source, total, payment_status, fulfillment_status, created_at')
        .eq('email', conversation.email)
        .order('created_at', { ascending: false }).limit(5);
      orders = od || [];
    }
    return NextResponse.json({ conversation, messages: messages || [], orders });
  }

  const { data } = await sb.from('chat_conversations')
    .select('id, name, email, topic, status, admin_unread, last_message_at, last_admin_at, assigned_to')
    .order('last_message_at', { ascending: false }).limit(200);
  return NextResponse.json({ conversations: data || [] });
}

// POST — admin reply to a conversation.
export async function POST(req: NextRequest) {
  if (!isAdminKey(req.headers.get('x-admin-key'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { conversationId, body } = await req.json();
  const text = String(body || '').trim();
  if (!conversationId || !text) return NextResponse.json({ error: 'Missing fields' }, { status: 400 });

  const sb = createServiceClient();
  const { error } = await sb.from('chat_messages')
    .insert({ conversation_id: conversationId, sender: 'admin', body: text });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const now = new Date().toISOString();
  await sb.from('chat_conversations')
    .update({ last_message_at: now, last_admin_at: now, admin_unread: 0, status: 'open' })
    .eq('id', conversationId);
  return NextResponse.json({ ok: true });
}

// PATCH — open/close a conversation.
export async function PATCH(req: NextRequest) {
  if (!isAdminKey(req.headers.get('x-admin-key'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { conversationId, status, assigned_to } = await req.json();
  const patch: Record<string, unknown> = {};
  if (status !== undefined) patch.status = status;
  if (assigned_to !== undefined) patch.assigned_to = assigned_to || null;
  if (!Object.keys(patch).length) return NextResponse.json({ ok: true });
  const sb = createServiceClient();
  const { error } = await sb.from('chat_conversations').update(patch).eq('id', conversationId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
