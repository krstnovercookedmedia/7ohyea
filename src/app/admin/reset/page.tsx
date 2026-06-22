'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function AdminResetPage() {
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | 'valid' | 'invalid'>('loading');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (!token) { setStatus('invalid'); return; }

    fetch('/api/admin/verify-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(r => r.json())
      .then(data => {
        if (data.ok) {
          try { sessionStorage.setItem('7oh_admin_key', token); } catch {}
          setStatus('valid');
          setTimeout(() => router.push('/admin'), 1500);
        } else {
          setStatus('invalid');
        }
      })
      .catch(() => setStatus('invalid'));
  }, [router]);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ink)', padding: 24 }}>
      <div style={{ width: '100%', maxWidth: 380 }}>
        <div className="card" style={{ padding: 36, textAlign: 'center' }}>
          {status === 'loading' && (
            <>
              <div style={{ width: 48, height: 48, borderRadius: '50%', border: '3px solid var(--line)', borderTopColor: 'var(--forest)', margin: '0 auto 20px', animation: 'spin 0.8s linear infinite' }} />
              <p style={{ color: 'var(--ink-3)' }}>Verifying link…</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </>
          )}
          {status === 'valid' && (
            <>
              <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 16px', border: '1px solid var(--forest)' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6L9 17l-5-5"/>
                </svg>
              </div>
              <p style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>Signed in</p>
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)' }}>Redirecting to admin panel…</p>
            </>
          )}
          {status === 'invalid' && (
            <>
              <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--warn-bg)', display: 'grid', placeItems: 'center', margin: '0 auto 16px' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--warn)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </div>
              <p style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>Link expired or invalid</p>
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 24 }}>Reset links expire after 1 hour. Request a new one.</p>
              <Link href="/admin/forgot-password" className="btn btn-primary btn-sm">Request new link</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
