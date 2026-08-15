'use client';
import { useState } from 'react';
import Link from 'next/link';
import { SITE } from '@/config/site';

export default function AdminForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    await fetch('/api/admin/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    }).catch(() => {});
    setSent(true);
    setLoading(false);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ink)', padding: 24 }}>
      <div style={{ width: '100%', maxWidth: 380 }}>
        <div className="card" style={{ padding: 36 }}>
          <div style={{ marginBottom: 28, textAlign: 'center' }}>
            <p style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--forest)', marginBottom: 10 }}>Admin</p>
            <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Reset password</h1>
            <p style={{ fontSize: 14, color: 'var(--ink-3)' }}>Enter your admin email to receive a sign-in link.</p>
          </div>

          {sent ? (
            <div style={{ textAlign: 'center' }}>
              <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 16px', border: '1px solid var(--forest)' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6L9 17l-5-5"/>
                </svg>
              </div>
              <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>Check your inbox</p>
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 24 }}>If that email matches the admin account, a sign-in link is on its way. It expires in 1 hour.</p>
              <Link href="/admin" style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 600 }}>← Back to admin</Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6, color: 'var(--ink-2)' }}>Admin email</label>
                <input
                  type="email" required value={email} onChange={e => setEmail(e.target.value)}
                  placeholder={SITE.contactEmail} autoFocus
                  style={{ width: '100%', padding: '11px 14px', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--ink)', fontSize: 15, outline: 'none', boxSizing: 'border-box' }}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={loading} style={{ marginTop: 4 }}>
                {loading ? 'Sending…' : 'Send sign-in link'}
              </button>
              <p style={{ textAlign: 'center', fontSize: 13 }}>
                <Link href="/admin" style={{ color: 'var(--ink-3)' }}>← Back to admin</Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
