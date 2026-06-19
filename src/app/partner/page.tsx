'use client';

import { useState } from 'react';
import Link from 'next/link';

const TRACKS = [
  { t: 'Wholesale', d: 'Licensed retailers and labs ordering at volume. Tiered pricing, batch documentation, and priority restock.' },
  { t: 'Practitioners', d: 'Naturopaths, harm-reduction orgs, and clinics who want a vetted, tested source to refer to — with full COA access.' },
  { t: 'Educators', d: 'Writers and community voices who share responsible-use information. We support content with data and lab access, not per-sale bounties.' },
];

const PRINCIPLES = [
  "We don't pay per-click or per-sale bounties that reward pushing volume.",
  "Partners must follow FTC/Competition Bureau disclosure and make no health claims.",
  "Every partner is reviewed individually — we can say no, and sometimes do.",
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

export default function PartnerPage() {
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [pf, setPf] = useState({ name: '', email: '', track: 'Wholesale', message: '' });
  const setPK = (k: string, v: string) => setPf(p => ({ ...p, [k]: v }));

  const sendPartner = async () => {
    if (!isValidEmail(pf.email)) { setEmailError('Please enter a valid email address.'); return; }
    setEmailError('');
    setSubmitError(false);
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'partner',
          name: pf.name,
          email: pf.email,
          subject: pf.track + ' partner application',
          message: pf.message,
        }),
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
      {/* Hero — dark */}
      <section style={{ background: 'var(--forest)', color: 'var(--paper)' }}>
        <div className="wrap" style={{ padding: '58px 32px 54px' }}>
          <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--sage-soft)' }}>Partner program</span>
          <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: '16px 0 0', maxWidth: 720 }}>
            A vetted partner network — not a volume affiliate scheme.
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.6, color: '#d4ddcf', maxWidth: 560, marginTop: 16 }}>
            We work with wholesalers, practitioners, and educators who share our standards. Built around transparency, not commission on quantity.
          </p>
        </div>
      </section>

      <section className="wrap" style={{ padding: '52px 32px 0' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 16 }}>
          {TRACKS.map((t, i) => (
            <div key={i} className="card" style={{ padding: 28 }}>
              <span className="mono" style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 700 }}>{String(i + 1).padStart(2, '0')}</span>
              <h3 style={{ fontSize: 19, margin: '8px 0 8px' }}>{t.t}</h3>
              <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.55 }}>{t.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: '44px 32px 0' }}>
        <div className="card" style={{ padding: 32, background: 'var(--sage-tint)', border: 'none' }}>
          <h3 className="display" style={{ fontSize: 22, marginBottom: 16 }}>How we keep it responsible</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {PRINCIPLES.map((p, i) => (
              <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 2 }}>
                  <path d="M20 6L9 17l-5-5"/>
                </svg>
                <span style={{ fontSize: 15, color: 'var(--ink-2)', lineHeight: 1.5 }}>{p}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: '44px 32px 0', maxWidth: 720 }}>
        <div style={{ marginBottom: 26, maxWidth: 640 }}>
          <span className="mono" style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 700, letterSpacing: '0.08em' }}>—</span>
          <h2 className="display" style={{ fontSize: 30, margin: '8px 0 10px' }}>Apply to partner</h2>
          <p style={{ fontSize: 15.5, color: 'var(--ink-3)', lineHeight: 1.55 }}>Tell us who you are and how you&apos;d work with us. We review every application personally.</p>
        </div>
        <div className="card" style={{ padding: 28 }}>
          {sent ? (
            <div style={{ textAlign: 'center', padding: '30px 0' }}>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 8 }}>Application received</h3>
              <p style={{ color: 'var(--ink-3)', fontSize: 14.5 }}>We&apos;ll be in touch after review — typically within a week.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <FormField label="Name / business" placeholder="Your name or company" value={pf.name} onChange={v => setPK('name', v)} />
                <FormField label="Email" placeholder="you@email.com" value={pf.email} onChange={v => { setPK('email', v); setEmailError(''); }} type="email" error={emailError} />
              </div>
              <label style={{ display: 'block' }}>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Which track?</span>
                <select value={pf.track} onChange={e => setPK('track', e.target.value)}
                  style={{ width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)' }}>
                  <option>Wholesale</option>
                  <option>Practitioner</option>
                  <option>Educator</option>
                </select>
              </label>
              <label style={{ display: 'block' }}>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Tell us about your work</span>
                <textarea rows={4} value={pf.message} onChange={e => setPK('message', e.target.value)} placeholder="Who you reach, and how you'd represent the products responsibly."
                  style={{ width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5, resize: 'vertical', border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
                  onFocus={e => (e.target.style.borderColor = 'var(--forest)')}
                  onBlur={e => (e.target.style.borderColor = 'var(--line)')}
                />
              </label>
              {submitError && <p style={{ fontSize: 13, color: 'var(--warn)', margin: 0 }}>Something went wrong. Please try again or email us directly.</p>}
              <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={sendPartner} disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit application'}
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="wrap" style={{ padding: '64px 32px 0' }}>
        <div className="card" style={{ padding: '44px', textAlign: 'center', background: 'var(--sage-tint)', border: 'none' }}>
          <h2 className="display" style={{ fontSize: 28, marginBottom: 10 }}>Questions before you start?</h2>
          <p style={{ fontSize: 15, color: 'var(--ink-2)', marginBottom: 22, maxWidth: 440, margin: '0 auto 22px' }}>Read the handling guide, or reach out — we&apos;d rather you ask than guess.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/learn" className="btn btn-primary">Handling guide</Link>
            <Link href="/contact" className="btn btn-ghost">Contact us</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
