import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { parseBody, chatSchema } from '@/lib/schemas';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper } from '@/lib/email';
import { SITE } from '@/config/site';
import { reportError } from '@/lib/report';

// Don't spam the admin inbox — at most one alert per conversation per window.
const NOTIFY_THROTTLE_MS = 5 * 60 * 1000;

// What the visitor is told when a write fails. Deliberately generic — the raw
// database error used to go straight to the browser, which names the table and
// the missing column. The real reason goes to error_log instead.
const SEND_FAILED = "That didn't send.";

// Shown automatically as the first reply unless the admin edits/disables it.
const DEFAULT_AUTOREPLY =
  `Thanks for reaching out! 🌿 A team member will get back to you as soon as possible, usually within a few hours. For anything urgent, email ${SITE.contactEmail}.`;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// POST — start a conversation and/or send a visitor message.
export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.chat);
  if (limited) return limited;

  try {
    const parsed = await parseBody(req, chatSchema);
    if (!parsed.ok) return parsed.response;
    const { conversationId, token, body, email, name, topic, page, context } = parsed.data;
    const text = String(body || '').trim();
    if (!text) return NextResponse.json({ error: 'Empty message' }, { status: 400 });
    if (text.length > 2000) return NextResponse.json({ error: 'Message too long' }, { status: 400 });
    if (!token || typeof token !== 'string') return NextResponse.json({ error: 'Missing token' }, { status: 400 });

    const sb = createServiceClient();
    let convId: string | undefined = conversationId;
    let conv: Record<string, unknown> | null = null;
    let isNew = false;

    if (convId) {
      // maybeSingle, not single: single() reports "no rows" as an error, so it
      // cannot tell a conversation that is gone from a database that cannot be
      // reached — and those need opposite answers. The same rule as
      // /api/blog/[slug]; see "Empty vs broken" in CLAUDE.md.
      const { data, error } = await sb.from('chat_conversations').select('*').eq('id', convId).maybeSingle();
      if (error) {
        // Answering 404 here would tell the widget to throw away a live
        // conversation over a transient blip, losing the visitor's history and
        // splitting the thread in the admin's inbox.
        void reportError('chat.lookup', error.message, { detail: { conversationId: convId } });
        return NextResponse.json({ error: SEND_FAILED }, { status: 500 });
      }
      // 🔴 `reset` is what makes this recoverable. The widget keeps the
      // conversation id in localStorage forever, so a row that no longer exists
      // — deleted, or from another environment's database — used to wedge chat
      // permanently for that visitor: every send answered 404, and the only
      // remedy was clearing site data, which no customer will do. Reported live
      // as "Not found. Your message is back in the box."
      //
      // A token mismatch is deliberately the same answer. It means this browser
      // cannot prove it owns the conversation, so it has no business appending
      // to it — but it is still someone trying to talk to us, and starting them
      // a fresh thread is the only useful thing to do with that.
      if (!data || data.visitor_token !== token) {
        return NextResponse.json({ error: 'Not found', reset: true }, { status: 404 });
      }
      conv = data;
    } else {
      const { data, error } = await sb.from('chat_conversations')
        .insert({
          visitor_token: token,
          email: email || null, name: name || null,
          topic: topic || null,
          page: (page || '').toString().slice(0, 200) || null,
          context: (context || '').toString().slice(0, 500) || null,
        })
        .select().single();
      if (error) {
        // A chat that cannot start is invisible from BOTH ends: the widget shows
        // the visitor their own message back, and the admin's Messages tab just
        // stays empty. Nothing anywhere said why until this row existed.
        // Most likely cause is a chat migration committed but never applied —
        // topic/page/context come from 2026_07_chat_enhancements.sql, and
        // inserting them into a table without them fails the whole conversation.
        void reportError('chat.conversation', error.message, {
          detail: { hint: 'Check 2026_07_live_chat.sql + _chat_enhancements.sql are applied' },
        });
        return NextResponse.json({ error: SEND_FAILED }, { status: 500 });
      }
      conv = data; convId = data.id as string; isNew = true;
    }

    if (!conv || !convId) return NextResponse.json({ error: 'Conversation error' }, { status: 500 });

    const { data: inserted, error: msgErr } = await sb.from('chat_messages')
      .insert({ conversation_id: convId, sender: 'visitor', body: text })
      .select('id, created_at').single();
    if (msgErr) {
      void reportError('chat.message', msgErr.message, { detail: { conversationId: convId } });
      return NextResponse.json({ error: SEND_FAILED }, { status: 500 });
    }

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = {
      last_message_at: now, last_visitor_at: now,
      admin_unread: (Number(conv.admin_unread) || 0) + 1, status: 'open',
    };
    if (email && !conv.email) patch.email = email;
    if (name && !conv.name) patch.name = name;
    await sb.from('chat_conversations').update(patch).eq('id', convId);

    // Throttled admin email so an offline admin still learns about the question.
    const lastNotified = conv.last_notified_at ? new Date(conv.last_notified_at as string).getTime() : 0;
    if (Date.now() - lastNotified > NOTIFY_THROTTLE_MS) {
      const to = process.env.ADMIN_EMAIL || process.env.RESEND_FROM_EMAIL || '';
      if (to) {
        const who = (conv.name as string) || 'A visitor';
        const em = conv.email ? ` (${conv.email})` : (email ? ` (${email})` : '');
        await sendEmail(to, `New chat message: ${who}`, emailWrapper(`
          <h2 style="margin:0 0 8px;font-size:20px;color:#111">New live-chat message</h2>
          <p style="margin:0 0 10px;color:#374151">${escapeHtml(who)}${escapeHtml(em)} wrote:</p>
          <blockquote style="margin:0 0 16px;padding:12px 16px;background:#f5f5f5;border-radius:8px;color:#111;line-height:1.5">${escapeHtml(text)}</blockquote>
          <p style="margin:0;color:#6b7280;font-size:13px">Reply from the admin panel → <strong>Messages</strong>.</p>
        `));
        await sb.from('chat_conversations').update({ last_notified_at: now }).eq('id', convId);
      }
    }

    // Automatic first reply so the visitor gets an instant acknowledgment.
    // Editable/toggleable from the admin panel (site_content); on by default.
    // Only fires on the first message of a new conversation, and never touches
    // admin_unread — a human still needs to answer.
    if (isNew) {
      const { data: settings } = await sb.from('site_content')
        .select('key, value').in('key', ['chat_autoreply_enabled', 'chat_autoreply_message']);
      const map: Record<string, string> = Object.fromEntries((settings || []).map(r => [r.key, r.value]));
      const enabled = map['chat_autoreply_enabled'] !== '0'; // default on
      const autoMsg = (map['chat_autoreply_message'] || DEFAULT_AUTOREPLY).trim();
      if (enabled && autoMsg) {
        const { error: autoErr } = await sb.from('chat_messages')
          .insert({ conversation_id: convId, sender: 'auto', body: autoMsg });
        // alert:false — the visitor's own message did land, so a missing
        // auto-reply is a lost courtesy rather than a lost enquiry.
        if (autoErr) void reportError('chat.autoreply', autoErr.message, { detail: { conversationId: convId }, alert: false });
      }
    }

    return NextResponse.json({ conversationId: convId, message: inserted });
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
}

// GET — poll for messages (?c=<id>&t=<token>&after=<ISO>).
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const convId = p.get('c'); const token = p.get('t'); const after = p.get('after');
  if (!convId || !token) return NextResponse.json({ messages: [] });

  const sb = createServiceClient();
  const { data: conv } = await sb.from('chat_conversations')
    .select('id, visitor_token').eq('id', convId).single();
  if (!conv || conv.visitor_token !== token) return NextResponse.json({ messages: [] });

  let q = sb.from('chat_messages')
    .select('id, sender, body, created_at')
    .eq('conversation_id', convId).order('created_at');
  if (after) q = q.gt('created_at', after);
  const { data } = await q;
  return NextResponse.json({ messages: data || [] });
}
