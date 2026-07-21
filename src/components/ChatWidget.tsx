'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { usePathname } from 'next/navigation';

interface Msg { id: string; sender: 'visitor' | 'admin'; body: string; created_at: string; }
interface Stored { conversationId: string; token: string; }

const STORE_KEY = '7oh_chat';
const OPEN_POLL = 2500;   // near-real-time while the panel is open
const IDLE_POLL = 9000;   // lighter background poll to catch replies when closed

export default function ChatWidget() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(false);

  const conv = useRef<Stored | null>(null);
  const lastTs = useRef<string | null>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) conv.current = JSON.parse(raw);
    } catch { /* ignore */ }
  }, []);

  const merge = useCallback((incoming: Msg[], fromPoll: boolean) => {
    if (!incoming.length) return;
    let added = false;
    setMessages(prev => {
      const next = [...prev];
      for (const m of incoming) {
        if (seenIds.current.has(m.id)) continue;
        seenIds.current.add(m.id);
        next.push(m);
        added = true;
        if (fromPoll && m.sender === 'admin' && !open) setUnread(true);
      }
      lastTs.current = next.length ? next[next.length - 1].created_at : lastTs.current;
      return next;
    });
    return added;
  }, [open]);

  const poll = useCallback(async () => {
    const c = conv.current;
    if (!c) return;
    try {
      const url = `/api/chat?c=${encodeURIComponent(c.conversationId)}&t=${encodeURIComponent(c.token)}${lastTs.current ? `&after=${encodeURIComponent(lastTs.current)}` : ''}`;
      const res = await fetch(url);
      const d = await res.json();
      if (Array.isArray(d.messages)) merge(d.messages, true);
    } catch { /* offline — try again next tick */ }
  }, [merge]);

  // Poll loop: fast when open, slow when closed (only if a conversation exists).
  useEffect(() => {
    if (!mounted) return;
    if (!conv.current) return;
    poll();
    const id = setInterval(poll, open ? OPEN_POLL : IDLE_POLL);
    return () => clearInterval(id);
  }, [mounted, open, poll]);

  useEffect(() => {
    if (open) { setUnread(false); scroller.current?.scrollTo({ top: 1e9, behavior: 'smooth' }); }
  }, [open, messages]);

  async function send() {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    // Optimistic echo
    const optimistic: Msg = { id: 'tmp-' + Date.now(), sender: 'visitor', body: text, created_at: new Date().toISOString() };
    setMessages(prev => [...prev, optimistic]);
    setInput('');
    try {
      if (!conv.current) {
        conv.current = { conversationId: '', token: (crypto.randomUUID?.() || String(Math.random()).slice(2)) };
      }
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: conv.current.conversationId || undefined,
          token: conv.current.token,
          body: text,
          email: email.trim() || undefined,
        }),
      });
      const d = await res.json();
      if (d.conversationId) {
        conv.current.conversationId = d.conversationId;
        try { localStorage.setItem(STORE_KEY, JSON.stringify(conv.current)); } catch { /* ignore */ }
        if (d.message?.id) {
          // Reconcile the optimistic echo with the stored row so the poll
          // (which fetches messages after this timestamp) can't duplicate it.
          seenIds.current.add(d.message.id);
          lastTs.current = d.message.created_at;
          setMessages(prev => prev.map(m => m.id === optimistic.id ? { ...m, id: d.message.id, created_at: d.message.created_at } : m));
        } else {
          lastTs.current = optimistic.created_at;
        }
        setTimeout(poll, 500);
      }
    } catch { /* network error — message stays echoed */ }
    setSending(false);
  }

  if (!mounted || pathname?.startsWith('/admin')) return null;

  const askEmail = !conv.current?.conversationId && messages.length === 0;

  return (
    <>
      {/* Launcher */}
      <button
        aria-label={open ? 'Close chat' : 'Open chat'}
        onClick={() => setOpen(o => !o)}
        style={{
          position: 'fixed', right: 20, bottom: 20, zIndex: 120,
          width: 58, height: 58, borderRadius: '50%', border: 'none', cursor: 'pointer',
          background: 'var(--forest)', color: '#fff', boxShadow: '0 8px 24px rgba(0,0,0,.24)',
          display: 'grid', placeItems: 'center', transition: 'transform .18s',
        }}
      >
        {open ? (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        ) : (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 0 1-.9-3.8 8.38 8.38 0 0 1 8.5-8.5 8.5 8.5 0 0 1 8.5 8.5z" /></svg>
        )}
        {unread && !open && (
          <span style={{ position: 'absolute', top: 4, right: 4, width: 14, height: 14, borderRadius: '50%', background: '#fff', border: '2px solid var(--forest)' }} />
        )}
      </button>

      {/* Panel */}
      {open && (
        <div style={{
          position: 'fixed', right: 20, bottom: 90, zIndex: 120,
          width: 'min(360px, calc(100vw - 40px))', height: 'min(520px, calc(100vh - 140px))',
          background: 'var(--card, #fff)', borderRadius: 18, boxShadow: '0 16px 48px rgba(0,0,0,.28)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '1px solid var(--line, #e6e6e6)',
        }}>
          {/* Header */}
          <div style={{ background: 'var(--forest)', color: '#fff', padding: '16px 18px' }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Chat with 7OHYEA</div>
            <div style={{ fontSize: 12.5, opacity: .85, marginTop: 2 }}>Ask us anything — we usually reply fast.</div>
          </div>

          {/* Messages */}
          <div ref={scroller} style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--paper, #faf9f7)' }}>
            {messages.length === 0 && (
              <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--ink-3, #888)', fontSize: 13.5, padding: 20, lineHeight: 1.5 }}>
                👋 Hi! Have a question about products, shipping, or your order? Send us a message.
              </div>
            )}
            {messages.map(m => (
              <div key={m.id} style={{ alignSelf: m.sender === 'visitor' ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
                <div style={{
                  padding: '9px 13px', borderRadius: 14, fontSize: 14, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                  background: m.sender === 'visitor' ? 'var(--forest)' : '#fff',
                  color: m.sender === 'visitor' ? '#fff' : 'var(--ink, #1a1a1a)',
                  border: m.sender === 'visitor' ? 'none' : '1px solid var(--line, #e6e6e6)',
                  borderBottomRightRadius: m.sender === 'visitor' ? 4 : 14,
                  borderBottomLeftRadius: m.sender === 'visitor' ? 14 : 4,
                }}>{m.body}</div>
              </div>
            ))}
          </div>

          {/* Composer */}
          <div style={{ borderTop: '1px solid var(--line, #e6e6e6)', padding: 12, background: 'var(--card, #fff)' }}>
            {askEmail && (
              <input
                type="email" value={email} onChange={e => setEmail(e.target.value)}
                placeholder="Your email (optional — so we can reply if you leave)"
                style={{ width: '100%', marginBottom: 8, padding: '9px 12px', fontSize: 13, border: '1px solid var(--line, #e6e6e6)', borderRadius: 10, outline: 'none', background: 'var(--paper, #faf9f7)', color: 'var(--ink, #1a1a1a)' }}
              />
            )}
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
              <textarea
                value={input} onChange={e => setInput(e.target.value)} rows={1}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder="Type your message…"
                style={{ flex: 1, resize: 'none', maxHeight: 96, padding: '10px 12px', fontSize: 14, fontFamily: 'inherit', border: '1px solid var(--line, #e6e6e6)', borderRadius: 12, outline: 'none', background: 'var(--paper, #faf9f7)', color: 'var(--ink, #1a1a1a)' }}
              />
              <button
                onClick={send} disabled={sending || !input.trim()}
                aria-label="Send"
                style={{ flexShrink: 0, width: 40, height: 40, borderRadius: '50%', border: 'none', cursor: input.trim() ? 'pointer' : 'default', background: input.trim() ? 'var(--forest)' : 'var(--line, #ddd)', color: '#fff', display: 'grid', placeItems: 'center' }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" /></svg>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
