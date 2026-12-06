'use client';

import { useState } from 'react';
import Link from 'next/link';
import AnimateIn from '@/components/AnimateIn';
import { SITE } from '@/config/site';

const CONTACT_BLOCKS = [
  { h: 'Email', lines: [SITE.contactEmail] },
  { h: 'Support', lines: ['Mon–Fri · business hours PT', 'Replies within 1 business day'] },
  { h: 'Based in', lines: ['British Columbia, Canada', 'Shipping Canada-wide'] },
];

function FormField({ label, value, onChange, placeholder, type = 'text', error }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; error?: string;
}) {
  return (
    <label style={{ display: 'block' }}>
      <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>{label}</span>
      <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        style={{ width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5, border: `1px solid ${error ? 'var(--warn)' : 'var(--line)'}`, borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
        onFocus={e => (e.target.style.borderColor = 'var(--forest)')}
        onBlur={e => (e.target.style.borderColor = error ? 'var(--warn)' : 'var(--line)')}
      />
      {error && <span style={{ fontSize: 12, color: 'var(--warn)', marginTop: 4, display: 'block' }}>{error}</span>}
    </label>
  );
}

const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

export default function ContactPage() {
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [f, setF] = useState({ name: '', email: '', subject: '', message: '' });
  const setK = (k: string, v: string) => setF(p => ({ ...p, [k]: v }));

  const send = async () => {
    if (!f.message) return;
    if (!isValidEmail(f.email)) { setEmailError("That email doesn't look right."); return; }
    setEmailError('');
    setSubmitError(false);
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'contact', ...f }),
      });
      if (!res.ok) throw new Error();
      setSent(true);
    } catch {
      setSubmitError(true);
    }
    setSubmitting(false);
  };

  return (
    <div className="rise">
      {/* Hero */}
      <section style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
        <div className="wrap" style={{ padding: '48px 32px 44px' }}>
          <AnimateIn>
            <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--forest)' }}>Contact</span>
          </AnimateIn>
          <AnimateIn delay={1}>
            <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: '16px 0 0', maxWidth: 720 }}>
              Questions about an order or a batch? Get in touch.
            </h1>
          </AnimateIn>
          <AnimateIn delay={2}>
            <p style={{ fontSize: 17, lineHeight: 1.6, color: 'var(--ink-3)', maxWidth: 560, marginTop: 16 }}>
              Reach our team for questions about products, lab data, or your order. We answer every message, usually within one business day.
            </p>
          </AnimateIn>
        </div>
      </section>

      <section className="wrap" style={{ padding: '52px 32px 0' }}>
        <div className="grid-contact">
          {/* Form */}
          <AnimateIn delay={1}>
          <div className="card" style={{ padding: 28 }}>
            {sent ? (
              <div style={{ textAlign: 'center', padding: '40px 0' }}>
                <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 18px' }}>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                </div>
                <h3 className="display" style={{ fontSize: 24, marginBottom: 8 }}>Message sent</h3>
                <p style={{ color: 'var(--ink-3)', fontSize: 14.5 }}>Thanks. We&apos;ll reply within one business day.</p>
              </div>
            ) : (
              <>
                <h3 style={{ fontSize: 19, marginBottom: 18 }}>Send us a message</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="grid-form-2col">
                    <FormField label="Name" placeholder="Your name" value={f.name} onChange={v => setK('name', v)} />
                    <FormField label="Email" placeholder="you@email.com" value={f.email} onChange={v => { setK('email', v); setEmailError(''); }} type="email" error={emailError} />
                  </div>
                  <FormField label="Subject" placeholder="Order #, product question, getting started…" value={f.subject} onChange={v => setK('subject', v)} />
                  <label style={{ display: 'block' }}>
                    <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Message</span>
                    <textarea rows={5} placeholder="How can we help?" value={f.message} onChange={e => setK('message', e.target.value)}
                      style={{ width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5, resize: 'vertical', border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
                      onFocus={e => (e.target.style.borderColor = 'var(--forest)')}
                      onBlur={e => (e.target.style.borderColor = 'var(--line)')}
                    />
                  </label>
                  {submitError && <p style={{ fontSize: 13, color: 'var(--warn)', margin: 0 }}>Something went wrong. Please try again or email us directly.</p>}
                  <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={send} disabled={submitting}>
                    {submitting ? 'Sending…' : 'Send message'}
                  </button>
                </div>
              </>
            )}
          </div>
          </AnimateIn>

          {/* Info */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {CONTACT_BLOCKS.map((b, i) => (
              <AnimateIn key={i} delay={(i + 1) as 1 | 2 | 3}>
                <div className="card card-hover" style={{ padding: 22 }}>
                  <h4 style={{ fontSize: 12.5, fontFamily: 'var(--mono)', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-4)', marginBottom: 10 }}>{b.h}</h4>
                  {b.lines.map((l, j) => <div key={j} style={{ fontSize: 15, color: 'var(--ink-2)', marginBottom: 3 }}>{l}</div>)}
                </div>
              </AnimateIn>
            ))}
            <AnimateIn delay={4}>
              <div className="card" style={{ padding: 22, background: 'var(--forest-darker)', color: 'var(--paper)', border: 'none' }}>
                <h4 style={{ fontSize: 15, marginBottom: 6 }}>Research use only</h4>
                <p style={{ fontSize: 13.5, color: '#c7ccd4', lineHeight: 1.55, marginBottom: 10 }}>
                  Our products are supplied strictly for laboratory and analytical research, and are not intended for human consumption. Always follow local regulations and your lab&apos;s safety protocols.
                </p>
                <div className="mono" style={{ fontSize: 16, fontWeight: 700 }}>{SITE.contactEmail}</div>
              </div>
            </AnimateIn>
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: '64px 32px 0' }}>
        <AnimateIn>
          <div className="card" style={{ padding: '44px', textAlign: 'center', background: 'var(--sage-tint)', border: 'none' }}>
            <h2 className="display" style={{ fontSize: 28, marginBottom: 10 }}>Looking for answers?</h2>
            <p style={{ fontSize: 15, color: 'var(--ink-2)', marginBottom: 22, maxWidth: 440, margin: '0 auto 22px' }}>Check our handling guide. Many questions are answered there.</p>
            <Link href="/learn" className="btn btn-primary">Handling guide</Link>
          </div>
        </AnimateIn>
      </section>
    </div>
  );
}
