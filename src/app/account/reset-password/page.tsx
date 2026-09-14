'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { leakedPasswordError, MIN_PASSWORD } from '@/lib/password';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    // Supabase appends #error=...&error_code=otp_expired to the redirect
    // when the link is already expired/used — catch that immediately
    // instead of waiting on an event that will never fire.
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (hash.get('error')) { setInvalid(true); return; }

    let recovered = false;
    const arrive = () => { if (!recovered) { recovered = true; setReady(true); } };

    // 🔴 ANY event that hands us a session, not `PASSWORD_RECOVERY` alone.
    // `updateUser({ password })` needs a session and does not care how it was
    // obtained, and the link that lands here is not always a recovery link: an
    // **invite** link — which is what the Wix member migration mails to ~345
    // people who have never signed in — fires `SIGNED_IN` instead. Listening
    // for one event only meant an invited customer waited out the timeout and
    // was told their link was invalid, on the single click the whole migration
    // depends on.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) arrive();
    });

    // ⚠️ And a session that was already established before this component
    // mounted fires nothing at all — the listener would wait for an event that
    // has already happened. Ask once, directly.
    void supabase.auth.getSession().then(({ data }) => { if (data.session) arrive(); });

    // A malformed or missing token produces no session by any route, so fall
    // back to an explicit error rather than spinning forever.
    const timeout = setTimeout(() => { if (!recovered) setInvalid(true); }, 6000);
    return () => { subscription.unsubscribe(); clearTimeout(timeout); };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < MIN_PASSWORD) { setError(`Your password needs at least ${MIN_PASSWORD} characters.`); return; }
    if (password !== confirm) { setError("Those two passwords don't match."); return; }
    setLoading(true);
    const leaked = await leakedPasswordError(password);
    if (leaked) { setError(leaked); setLoading(false); return; }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setError("We couldn't update your password. Please request a new reset link and try again.");
      setLoading(false);
    } else {
      setDone(true);
      setTimeout(() => router.push('/account'), 2000);
    }
  };

  if (done) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
        <div style={{ width: '100%', maxWidth: 420, textAlign: 'center' }}>
          <div style={{ width: 60, height: 60, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 20px', border: '1px solid var(--forest)' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6L9 17l-5-5"/>
            </svg>
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>Password updated</h1>
          <p style={{ fontSize: 14, color: 'var(--ink-3)' }}>Redirecting to your account…</p>
        </div>
      </div>
    );
  }

  if (invalid) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
        <div style={{ width: '100%', maxWidth: 420, textAlign: 'center' }}>
          <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--warn-bg)', display: 'grid', placeItems: 'center', margin: '0 auto 16px' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--warn)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Link expired or invalid</h1>
          <p style={{ fontSize: 14, color: 'var(--ink-3)', marginBottom: 24 }}>Reset links expire after a while. Request a new one and try again.</p>
          <Link href="/account/forgot-password" className="btn btn-primary btn-sm">Request new link</Link>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
        <div style={{ width: '100%', maxWidth: 420, textAlign: 'center' }}>
          <div style={{ width: 48, height: 48, borderRadius: '50%', border: '3px solid var(--line)', borderTopColor: 'var(--forest)', margin: '0 auto 20px', animation: 'spin 0.8s linear infinite' }} />
          <p style={{ color: 'var(--ink-3)', fontSize: 15 }}>Verifying your reset link…</p>
          <p style={{ color: 'var(--ink-4)', fontSize: 13, marginTop: 8 }}>
            Taking too long? <Link href="/account/forgot-password" style={{ color: 'var(--forest)', fontWeight: 600 }}>Request a new link</Link>
          </p>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ marginBottom: 32, textAlign: 'center' }}>
          <p className="eyebrow" style={{ justifyContent: 'center', marginBottom: 12 }}>Account</p>
          <h1 className="display" style={{ fontSize: 'clamp(1.8rem, 5vw, 2.6rem)', fontWeight: 700, marginBottom: 10 }}>Choose a new password</h1>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {error && (
            <div style={{ background: 'var(--warn-bg)', color: 'var(--warn)', padding: '12px 16px', borderRadius: 'var(--r-sm)', fontSize: 14 }}>
              {error}
            </div>
          )}
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--ink-2)' }}>New password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'} required value={password} onChange={e => setPassword(e.target.value)}
                placeholder="At least 6 characters" autoFocus
                style={{ width: '100%', padding: '12px 44px 12px 14px', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', fontSize: 15, outline: 'none', boxSizing: 'border-box' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(s => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', display: 'grid', placeItems: 'center', width: 34, height: 34, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-3)', padding: 0 }}
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                    <line x1="1" y1="1" x2="23" y2="23"/>
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
                  </svg>
                )}
              </button>
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--ink-2)' }}>Confirm password</label>
            <input
              type={showPassword ? 'text' : 'password'} required value={confirm} onChange={e => setConfirm(e.target.value)}
              placeholder="Same password again"
              style={{ width: '100%', padding: '12px 14px', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', fontSize: 15, outline: 'none', boxSizing: 'border-box' }}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={loading} style={{ marginTop: 4 }}>
            {loading ? 'Updating…' : 'Set new password'}
          </button>
        </form>
      </div>
    </div>
  );
}
