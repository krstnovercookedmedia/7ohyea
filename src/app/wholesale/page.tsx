'use client';

import { useState } from 'react';
import Link from 'next/link';
import { SITE } from '@/config/site';

const PERKS = [
  { t: 'Tiered bulk pricing', d: 'Volume discounts on tablets, scaled to your order size.' },
  { t: 'Material documentation', d: 'The independent COA and purity report for the powder your order is pressed from, ready for your records and clients.' },
  { t: 'Priority restock', d: 'Standing orders and early access to new strengths and formats before they hit the catalog.' },
  { t: 'Domestic & discreet', d: 'Shipped from British Columbia within Canada, with no border fees, no USD exchange, and plain packaging.' },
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

export default function WholesalePage() {
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [f, setF] = useState({ name: '', email: '', phone: '', volume: '', message: '' });
  const setK = (k: string, v: string) => setF(p => ({ ...p, [k]: v }));

  const send = async () => {
    if (!isValidEmail(f.email)) { setEmailError("That email doesn't look right."); return; }
    setEmailError('');
    setSubmitError(false);
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'wholesale',
          name: f.name,
          email: f.email,
          subject: 'Wholesale inquiry' + (f.volume ? ' · ' + f.volume : ''),
          message: `Phone: ${f.phone || '—'}\nEstimated volume: ${f.volume || '—'}\n\n${f.message}`,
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
          <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--sage-soft)' }}>Wholesale inquiries</span>
          <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: '16px 0 0', maxWidth: 720 }}>
            Bulk 7OH for retailers, clinics, and labs.
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.6, color: '#c7ccd4', maxWidth: 560, marginTop: 16 }}>
            Ordering at volume? We supply licensed retailers and research teams across Canada with tiered pricing and full batch documentation.
          </p>
        </div>
      </section>

      {/* Email callout */}
      <section className="wrap" style={{ padding: '40px 32px 0' }}>
        <div className="card" style={{ padding: '26px 30px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', background: 'var(--sage-tint)', border: 'none' }}>
          {/* minWidth: 0 so this flex item can shrink, and a fluid size on the
              address itself. At a fixed 26px the email is ~334px wide and an
              email has no break opportunity, so at 360px it was clipped
              mid-word ("…@gmail.co"). It also stretched this div wide enough
              that the label above stopped wrapping and was cut off too — one
              cause, two visible symptoms. */}
          <div style={{ minWidth: 0, flex: '1 1 auto' }}>
            <div className="mono" style={{ fontSize: 12, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--forest-deep)', marginBottom: 6 }}>For bulk purchasing options, contact</div>
            <a href={`mailto:${SITE.contactEmail}`} className="display" style={{ fontSize: 'clamp(17px,5.2vw,26px)', fontWeight: 700, color: 'var(--forest-deep)', textDecoration: 'none', display: 'block', overflowWrap: 'anywhere' }}>{SITE.contactEmail}</a>
          </div>
          <a className="btn btn-primary" href={`mailto:${SITE.contactEmail}?subject=Wholesale%20inquiry`}>Email us</a>
        </div>
      </section>

      <section className="wrap" style={{ padding: '40px 32px 0' }}>
        {/* grid-2col-pos rather than an inline repeat(2,1fr): it collapses to a
            single column at ≤768px. Two hardcoded columns put "Tiered bulk
            pricing" on three lines at 360px. */}
        <div className="grid-2col-pos">
          {PERKS.map((p, i) => (
            <div key={i} className="card" style={{ padding: 26, borderTop: '3px solid var(--forest)' }}>
              <h3 style={{ fontSize: 18, marginBottom: 8 }}>{p.t}</h3>
              <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.55 }}>{p.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: '48px 32px 0', maxWidth: 720 }}>
        <div style={{ marginBottom: 26, maxWidth: 640 }}>
          <span className="mono" style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 700, letterSpacing: '0.08em' }}>—</span>
          <h2 className="display" style={{ fontSize: 30, margin: '8px 0 10px' }}>Request a wholesale quote</h2>
          <p style={{ fontSize: 15.5, color: 'var(--ink-3)', lineHeight: 1.55 }}>Tell us what you need and we&apos;ll get back to you with pricing, usually within one business day.</p>
        </div>
        <div className="card" style={{ padding: 28 }}>
          {sent ? (
            <div style={{ textAlign: 'center', padding: '30px 0' }}>
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 18px' }}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
              </div>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 8 }}>Inquiry received</h3>
              <p style={{ color: 'var(--ink-3)', fontSize: 14.5 }}>Thanks. We&apos;ll reply with wholesale pricing shortly.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <FormField label="Name / business" placeholder="Your name or company" value={f.name} onChange={v => setK('name', v)} />
                <FormField label="Email" placeholder="you@email.com" value={f.email} onChange={v => { setK('email', v); setEmailError(''); }} type="email" error={emailError} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <FormField label="Phone (optional)" placeholder="(555) 000-0000" value={f.phone} onChange={v => setK('phone', v)} />
                <FormField label="Estimated monthly volume" placeholder="e.g. 500 tablets / 50 g" value={f.volume} onChange={v => setK('volume', v)} />
              </div>
              <label style={{ display: 'block' }}>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>What are you looking for?</span>
                <textarea rows={4} value={f.message} onChange={e => setK('message', e.target.value)} placeholder="Products, strengths, and any documentation requirements."
                  style={{ width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5, resize: 'vertical', border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
                  onFocus={e => (e.target.style.borderColor = 'var(--forest)')}
                  onBlur={e => (e.target.style.borderColor = 'var(--line)')}
                />
              </label>
              {submitError && <p style={{ fontSize: 13, color: 'var(--warn)', margin: 0 }}>Something went wrong. Please try again or email us directly.</p>}
              <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={send} disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit inquiry'}
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="wrap" style={{ padding: '64px 32px 0' }}>
        <div className="card" style={{ padding: '44px', textAlign: 'center', background: 'var(--sage-tint)', border: 'none' }}>
          <h2 className="display" style={{ fontSize: 28, marginBottom: 10 }}>Questions before you start?</h2>
          <p style={{ fontSize: 15, color: 'var(--ink-2)', marginBottom: 22, maxWidth: 440, margin: '0 auto 22px' }}>Read the handling guide, or reach out. We&apos;d rather you ask than guess.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/learn" className="btn btn-primary">Handling guide</Link>
            <Link href="/contact" className="btn btn-ghost">Contact us</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
