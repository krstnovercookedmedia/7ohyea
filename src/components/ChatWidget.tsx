'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { SITE } from '@/config/site';
import { PRODUCTS } from '@/lib/products';
import { orderLineLabel } from '@/lib/orderLine';
import type { Product } from '@/lib/products';
import { DEFAULT_FAQS, type ChatFaq } from '@/lib/chatDefaults';
import { fetchWithTimeout } from '@/lib/fetchTimeout';

interface Msg { id: string; sender: 'visitor' | 'admin' | 'auto'; body: string; created_at: string; }
interface Stored { conversationId: string; token: string; name?: string; email?: string; }

const STORE_KEY = '7oh_chat';
const OPEN_POLL = 2500;
const IDLE_POLL = 9000;

const TOPICS = ['General question', 'Shipping', 'Product / research use', 'My order', 'Payment', 'Wholesale'];

function linkify(text: string) {
  return text.split(/(https?:\/\/[^\s]+)/g).map((p, i) =>
    /^https?:\/\//.test(p)
      ? <a key={i} href={p} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>{p}</a>
      : <span key={i}>{p}</span>);
}
const fmtTime = (t: string) => { try { return new Date(t).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };

export default function ChatWidget() {
  const pathname = usePathname();
  const cartItems = useCart(s => s.items);
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'home' | 'form' | 'chat'>('home');

  const [online, setOnline] = useState(false);
  const [expectation, setExpectation] = useState('We typically reply within a few hours.');
  const [faqs, setFaqs] = useState<ChatFaq[]>(DEFAULT_FAQS);
  const [catalog, setCatalog] = useState<Product[]>(PRODUCTS);

  const [messages, setMessages] = useState<Msg[]>([]);
  const [botLog, setBotLog] = useState<{ q: string; a: string }[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [unread, setUnread] = useState(false);
  // Set whenever a send fails. Until this existed the widget had NO error state
  // at all: a rejected message stayed on screen looking delivered, so a customer
  // whose enquiry reached nobody had no way to find out.
  const [sendError, setSendError] = useState('');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState(TOPICS[0]);

  const conv = useRef<Stored | null>(null);
  const lastTs = useRef<string | null>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setCatalog(d.products); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setMounted(true);
    const mq = () => setIsMobile(window.innerWidth < 480);
    mq(); window.addEventListener('resize', mq);
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        conv.current = JSON.parse(raw);
        if (conv.current?.conversationId) setView('chat');
        if (conv.current?.name) setName(conv.current.name);
        if (conv.current?.email) setEmail(conv.current.email);
      }
    } catch { /* ignore */ }
    fetch('/api/chat/config').then(r => r.json()).then(d => {
      setOnline(!!d.online);
      if (d.expectation) setExpectation(d.expectation);
      if (Array.isArray(d.faqs) && d.faqs.length) setFaqs(d.faqs);
    }).catch(() => {});
    return () => window.removeEventListener('resize', mq);
  }, []);

  const merge = useCallback((incoming: Msg[], fromPoll: boolean) => {
    if (!incoming.length) return;
    setMessages(prev => {
      const next = [...prev];
      for (const m of incoming) {
        if (seenIds.current.has(m.id)) continue;
        seenIds.current.add(m.id);
        next.push(m);
        if (m.sender !== 'visitor') { setTyping(false); if (fromPoll && !open) setUnread(true); }
      }
      lastTs.current = next.length ? next[next.length - 1].created_at : lastTs.current;
      return next;
    });
  }, [open]);

  const poll = useCallback(async () => {
    const c = conv.current;
    if (!c?.conversationId) return;
    try {
      const url = `/api/chat?c=${encodeURIComponent(c.conversationId)}&t=${encodeURIComponent(c.token)}${lastTs.current ? `&after=${encodeURIComponent(lastTs.current)}` : ''}`;
      const d = await fetch(url).then(r => r.json());
      if (Array.isArray(d.messages)) merge(d.messages, true);
    } catch { /* retry next tick */ }
  }, [merge]);

  useEffect(() => {
    if (!mounted || !conv.current?.conversationId) return;
    poll();
    const id = setInterval(poll, open ? OPEN_POLL : IDLE_POLL);
    return () => clearInterval(id);
  }, [mounted, open, poll]);

  useEffect(() => {
    if (open) { setUnread(false); requestAnimationFrame(() => scroller.current?.scrollTo({ top: 1e9, behavior: 'smooth' })); }
  }, [open, messages, view, botLog, typing]);

  function cartSummary(): string {
    if (!cartItems.length) return '';
    // The same wording as the receipt and the packing screen — `(10-pack)` on a
    // powder means 1 g, and the person reading this summary has to answer a
    // question about the actual cart.
    return cartItems.map(i => {
      const p = catalog.find(x => x.id === i.id);
      return orderLineLabel(p?.name || i.id, i.qty, i.pack, p?.unit);
    }).join(', ');
  }

  async function send(first: boolean) {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError('');
    const optimistic: Msg = { id: 'tmp-' + Date.now(), sender: 'visitor', body: text, created_at: new Date().toISOString() };
    setMessages(prev => [...prev, optimistic]);
    setInput('');
    setTyping(true);
    setTimeout(() => setTyping(false), 8000); // fallback so dots never hang
    // Both failure routes end here: an exception, and a 200 whose body carries
    // no conversation id. The second is the one the outage produced.
    const failed = (why: string) => {
      setTyping(false);
      setSendError(why || "That didn't send.");
      // Drop the bubble that implied delivery, and put the text back in the box
      // so a long question isn't lost.
      setMessages(prev => prev.filter(m => m.id !== optimistic.id));
      setInput(text);
    };
    try {
      if (!conv.current) conv.current = { conversationId: '', token: (crypto.randomUUID?.() || String(Math.random()).slice(2)) };

      const post = async (conversationId: string) => {
        const isFirst = !conversationId;
        const r = await fetch('/api/chat', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId: conversationId || undefined,
            token: conv.current!.token, body: text,
            ...(isFirst ? { name: name.trim() || undefined, email: email.trim() || undefined, topic, page: pathname, context: cartSummary() || undefined } : {}),
          }),
        });
        return { r, d: await r.json().catch(() => ({} as Record<string, unknown>)) };
      };

      let { r: res, d } = await post(conv.current.conversationId);

      // 🔴 A stored conversation the server no longer recognises used to wedge
      // this widget FOREVER. The id lives in localStorage, so once the row was
      // gone every send came back 404 and the visitor saw "Not found. Your
      // message is back in the box" on every attempt, with no way out short of
      // clearing site data. Observed on the live site.
      //
      // So: drop the dead conversation and send the same text again as a new
      // one. Retried exactly once, and only on the server's explicit `reset` —
      // a 500 must NOT land here, or a database blip would abandon a live
      // conversation and split the thread in the admin's inbox.
      if (res.status === 404 && (d as { reset?: boolean }).reset && conv.current.conversationId) {
        conv.current = { conversationId: '', token: conv.current.token };
        try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
        // The old thread's ids and cursor belong to a conversation that no
        // longer exists; carrying them over would filter out the new one's
        // messages as already seen.
        seenIds.current = new Set();
        lastTs.current = null;
        // Keep the pending bubble and only the pending bubble: the rest of the
        // thread belongs to a conversation that is gone, and dropping this one
        // too would leave the swap below with nothing to replace — the message
        // would send and vanish off the visitor's screen.
        setMessages(prev => prev.filter(m => m.id === optimistic.id));
        ({ r: res, d } = await post(''));
      }
      if (d.conversationId) {
        conv.current = { ...conv.current, conversationId: d.conversationId, name: name.trim(), email: email.trim() };
        try { localStorage.setItem(STORE_KEY, JSON.stringify(conv.current)); } catch { /* ignore */ }
        if (d.message?.id) {
          seenIds.current.add(d.message.id); lastTs.current = d.message.created_at;
          setMessages(prev => prev.map(m => m.id === optimistic.id ? { ...m, id: d.message.id, created_at: d.message.created_at } : m));
        } else { lastTs.current = optimistic.created_at; }
        setTimeout(poll, 500);
      } else {
        failed(typeof d?.error === 'string' ? d.error : '');
      }
    } catch {
      failed('');
    }
    setSending(false);
    void first;
  }

  function startHuman() { setView(conv.current?.conversationId || (name && email) ? 'chat' : 'form'); }
  function submitForm() { if (!name.trim() || !email.trim()) return; setView('chat'); }

  if (!mounted || pathname?.startsWith('/admin')) return null;

  const panelStyle: React.CSSProperties = isMobile
    ? { position: 'fixed', inset: 0, zIndex: 120, borderRadius: 0, width: '100%', height: '100%' }
    : { position: 'fixed', right: 20, bottom: 90, zIndex: 120, width: 'min(370px, calc(100vw - 40px))', height: 'min(560px, calc(100vh - 130px))', borderRadius: 18, boxShadow: '0 16px 48px rgba(0,0,0,.28)' };

  return (
    <>
      {/* Launcher */}
      {!(open && isMobile) && (
        <button className="chat-launcher chat-fab" aria-label={open ? 'Close chat' : 'Open chat'} onClick={() => setOpen(o => !o)}
          /* Size and offsets live in globals.css under `.chat-fab`, NOT here:
             inline styles outrank a stylesheet, so with them here the mobile
             media query could only shrink the button by adding !important to
             every property. See the .chat-fab rules for the values. */
          style={{ position: 'fixed', zIndex: 120, borderRadius: '50%', border: 'none', cursor: 'pointer', background: 'var(--forest)', color: '#fff', boxShadow: '0 8px 24px rgba(0,0,0,.24)', display: 'grid', placeItems: 'center' }}>
          {open
            ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            : <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 0 1-.9-3.8 8.38 8.38 0 0 1 8.5-8.5 8.5 8.5 0 0 1 8.5 8.5z" /></svg>}
          {unread && !open && <span style={{ position: 'absolute', top: 4, right: 4, width: 14, height: 14, borderRadius: '50%', background: '#fff', border: '2px solid var(--forest)' }} />}
        </button>
      )}

      {/* Panel */}
      {open && (
        <div style={{ ...panelStyle, background: 'var(--card, #fff)', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: isMobile ? 'none' : '1px solid var(--line, #e6e6e6)', animation: 'chatPanelIn .22s ease' }}>
          {/* Header */}
          <div style={{ background: 'var(--forest)', color: '#fff', padding: '15px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>Chat with 7OHYEA</div>
              <div style={{ fontSize: 12, opacity: .9, marginTop: 3, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: online ? '#4ade80' : '#fbbf24', display: 'inline-block' }} />
                {online ? 'Online now' : 'Away'} · {online ? 'replies in minutes' : expectation}
              </div>
            </div>
            <button aria-label="Close" onClick={() => setOpen(false)} style={{ background: 'rgba(255,255,255,.16)', border: 'none', color: '#fff', width: 30, height: 30, borderRadius: '50%', cursor: 'pointer', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>

          {/* Body */}
          <div ref={scroller} style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--paper, #faf9f7)' }}>
            {/* HOME: greeting + FAQ deflection.
                Also rendered behind the pre-chat FORM. It used to be `view ===
                'home'` alone, which meant tapping "Message our team" wiped the
                greeting, the question you had just asked and the answer you had
                just been given — the conversation you are writing in about. On
                desktop the panel is short enough that this reads as a form; at
                full-screen mobile it left roughly two thirds of the display
                empty above the fields. */}
            {(view === 'home' || view === 'form') && (
              <>
                <Bubble side="left">👋 Hi! Questions about products, shipping, or your order? Pick one below or send us a message.</Bubble>
                {botLog.map((b, i) => (
                  <div key={i} style={{ display: 'contents' }}>
                    <Bubble side="right">{b.q}</Bubble>
                    <Bubble side="left">{b.a}</Bubble>
                  </div>
                ))}
                {/* The chips and the call to action are the one part that does
                    NOT survive into the form: they are how you get here, and
                    offering them again under a half-filled form is just noise. */}
                {view === 'home' && (
                  <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 4 }}>
                      {faqs.filter(f => !botLog.some(b => b.q === f.q)).map(f => (
                        <button key={f.q} onClick={() => setBotLog(l => [...l, f])}
                          style={{ background: '#fff', border: '1px solid var(--forest)', color: 'var(--forest)', padding: '7px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>{f.q}</button>
                      ))}
                    </div>
                    {botLog.length > 0 && <Bubble side="left">Still need help?</Bubble>}
                    <button onClick={startHuman} style={{ marginTop: 6, background: 'var(--forest)', color: '#fff', border: 'none', padding: '11px 14px', borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                      💬 Message our team
                    </button>
                  </>
                )}
              </>
            )}

            {/* CHAT: real thread */}
            {view === 'chat' && (
              <>
                {messages.length === 0 && <Bubble side="left">Hi! 👋 Ask us anything and we&apos;ll get right back to you.</Bubble>}
                {messages.map(m => (
                  <div key={m.id} style={{ alignSelf: m.sender === 'visitor' ? 'flex-end' : 'flex-start', maxWidth: '84%' }}>
                    <div style={{ padding: '9px 13px', borderRadius: 14, fontSize: 14, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: m.sender === 'visitor' ? 'var(--forest)' : '#fff', color: m.sender === 'visitor' ? '#fff' : 'var(--ink, #1a1a1a)', border: m.sender === 'visitor' ? 'none' : '1px solid var(--line, #e6e6e6)', borderBottomRightRadius: m.sender === 'visitor' ? 4 : 14, borderBottomLeftRadius: m.sender === 'visitor' ? 14 : 4 }}>{linkify(m.body)}</div>
                    <div style={{ fontSize: 10, color: 'var(--ink-4, #aaa)', marginTop: 3, textAlign: m.sender === 'visitor' ? 'right' : 'left' }}>
                      {m.sender === 'auto' ? 'Auto-reply · ' : ''}{fmtTime(m.created_at)}
                    </div>
                  </div>
                ))}
                {/* A dead end with a way out. The text is already back in the
                    box, and the address is one a person actually reads —
                    telling someone to "try again" while the server rejects
                    every message just wastes their time. */}
                {sendError && (
                  <div role="alert" style={{ alignSelf: 'stretch', background: 'var(--warn-bg)', border: '1px solid var(--warn)', borderRadius: 12, padding: '10px 13px', fontSize: 12.5, lineHeight: 1.5, color: 'var(--warn)' }}>
                    {sendError} Your message is back in the box — or email{' '}
                    <a href={`mailto:${SITE.contactEmail}`} style={{ color: 'var(--warn)', fontWeight: 600 }}>{SITE.contactEmail}</a>.
                  </div>
                )}
                {typing && (
                  <div style={{ alignSelf: 'flex-start', background: '#fff', border: '1px solid var(--line, #e6e6e6)', borderRadius: 14, padding: '11px 14px', display: 'flex', gap: 4 }}>
                    {[0, 1, 2].map(i => <span key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--ink-3, #999)', animation: `chatDot 1.2s ${i * 0.15}s infinite` }} />)}
                  </div>
                )}
              </>
            )}
          </div>

          {/* FORM: pre-chat capture */}
          {view === 'form' && (
            <div style={{ padding: 16, borderTop: '1px solid var(--line, #e6e6e6)', background: 'var(--card, #fff)' }}>
              <div style={{ fontSize: 13, color: 'var(--ink-3, #777)', marginBottom: 10 }}>Tell us who you are so we can follow up, even if you leave.</div>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Your name"
                style={inp} />
              <input value={email} onChange={e => setEmail(e.target.value)} type="email" placeholder="Email"
                style={{ ...inp, marginTop: 8 }} />
              <select value={topic} onChange={e => setTopic(e.target.value)} style={{ ...inp, marginTop: 8 }}>
                {TOPICS.map(t => <option key={t}>{t}</option>)}
              </select>
              <button onClick={submitForm} disabled={!name.trim() || !email.trim()}
                style={{ width: '100%', marginTop: 12, background: name.trim() && email.trim() ? 'var(--forest)' : 'var(--line, #ddd)', color: '#fff', border: 'none', padding: '11px', borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: name.trim() && email.trim() ? 'pointer' : 'default' }}>
                Start chat →
              </button>
            </div>
          )}

          {/* Composer (chat only) */}
          {view === 'chat' && (
            <div style={{ borderTop: '1px solid var(--line, #e6e6e6)', padding: 12, background: 'var(--card, #fff)', display: 'flex', gap: 8, alignItems: 'flex-end' }}>
              <textarea value={input} onChange={e => setInput(e.target.value)} rows={1}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(false); } }}
                placeholder="Type your message…"
                style={{ flex: 1, resize: 'none', maxHeight: 96, padding: '10px 12px', fontSize: 14, fontFamily: 'inherit', border: '1px solid var(--line, #e6e6e6)', borderRadius: 12, outline: 'none', background: 'var(--paper, #faf9f7)', color: 'var(--ink, #1a1a1a)' }} />
              <button onClick={() => send(false)} disabled={sending || !input.trim()} aria-label="Send"
                style={{ flexShrink: 0, width: 40, height: 40, borderRadius: '50%', border: 'none', cursor: input.trim() ? 'pointer' : 'default', background: input.trim() ? 'var(--forest)' : 'var(--line, #ddd)', color: '#fff', display: 'grid', placeItems: 'center' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" /></svg>
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', fontSize: 14, border: '1px solid var(--line, #e6e6e6)', borderRadius: 10, outline: 'none', background: 'var(--paper, #faf9f7)', color: 'var(--ink, #1a1a1a)', fontFamily: 'inherit' };

function Bubble({ side, children }: { side: 'left' | 'right'; children: React.ReactNode }) {
  return (
    <div style={{ alignSelf: side === 'right' ? 'flex-end' : 'flex-start', maxWidth: '84%' }}>
      <div style={{ padding: '9px 13px', borderRadius: 14, fontSize: 14, lineHeight: 1.45, background: side === 'right' ? 'var(--forest)' : '#fff', color: side === 'right' ? '#fff' : 'var(--ink, #1a1a1a)', border: side === 'right' ? 'none' : '1px solid var(--line, #e6e6e6)' }}>
        {typeof children === 'string' ? linkify(children) : children}
      </div>
    </div>
  );
}
