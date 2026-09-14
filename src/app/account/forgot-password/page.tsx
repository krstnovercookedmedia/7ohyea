'use client';
import { useState } from 'react';
import Link from 'next/link';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    // 🔴 OUR route, not `supabase.auth.resetPasswordForEmail`. That call asks
    // SUPABASE to send the mail, and Supabase's built-in SMTP is development-
    // only and rate limited to a couple of messages an hour — so on a live
    // store it delivers to the first person who asks and silently to nobody
    // after. Reported 2026-09-14 as "no one is getting the email", which is
    // precisely that. Every other email this store sends goes through Resend;
    // this one alone did not, which is why verifying the sending domain never
    // fixed it. See `src/app/api/account/forgot-password/route.ts`.
    //
    // ⚠️ The failure is now visible SERVER-side (`auth.reset.*` in error_log),
    // so the client no longer has to be the only witness.
    await fetch('/api/account/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    }).catch(() => { /* the confirmation below is deliberately unconditional */ });

    // 🔴 The visitor is told the same thing either way, ON PURPOSE — saying
    // "no account with that address" turns this form into a way to test which
    // of your customers shop here, and for this store that discloses a drug
    // purchase. The route answers `{ ok: true }` on every path for the same
    // reason, so there is nothing here worth branching on.
    setSent(true);
    setLoading(false);
  };

  return (
    <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ marginBottom: 32, textAlign: 'center' }}>
          <p className="eyebrow" style={{ justifyContent: 'center', marginBottom: 12 }}>Account</p>
          <h1 className="display" style={{ fontSize: 'clamp(1.8rem, 5vw, 2.6rem)', fontWeight: 700, marginBottom: 10 }}>Forgot password</h1>
          <p style={{ color: 'var(--ink-3)', fontSize: 15 }}>We&apos;ll send a reset link to your email.</p>
        </div>

        {sent ? (
          <div className="card" style={{ padding: 32, textAlign: 'center' }}>
            <div style={{ width: 60, height: 60, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 20px', border: '1px solid var(--forest)' }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                <polyline points="22,6 12,13 2,6"/>
              </svg>
            </div>
            <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 8 }}>Check your inbox</h2>
            <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, marginBottom: 24 }}>
              If <strong>{email}</strong> has an account, a password reset link is on its way. Check your spam folder if it doesn&apos;t arrive in a few minutes.
            </p>
            <Link href="/account/login" style={{ fontSize: 14, color: 'var(--forest)', fontWeight: 600 }}>← Back to sign in</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--ink-2)' }}>Email address</label>
              <input
                type="email" required value={email} onChange={e => setEmail(e.target.value)}
                placeholder="you@email.com" autoFocus
                style={{
                  width: '100%', padding: '12px 14px', borderRadius: 'var(--r-sm)',
                  border: '1px solid var(--line)', background: 'var(--card)',
                  color: 'var(--ink)', fontSize: 15, outline: 'none', boxSizing: 'border-box',
                }}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={loading} style={{ marginTop: 4 }}>
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
            <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--ink-3)' }}>
              Remember it?{' '}
              <Link href="/account/login" style={{ color: 'var(--forest)', fontWeight: 600 }}>Sign in</Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
