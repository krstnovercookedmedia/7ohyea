'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      const m = error.message.toLowerCase();
      setError(
        m.includes('invalid') ? "That email or password doesn't match. Please try again."
        : m.includes('confirm') ? "Please confirm your email first — check your inbox for the link."
        : "We couldn't sign you in. Please try again."
      );
      setLoading(false);
    } else {
      router.push('/account');
    }
  };

  return (
    <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ marginBottom: 36, textAlign: 'center' }}>
          <p className="eyebrow" style={{ justifyContent: 'center', marginBottom: 12 }}>Account</p>
          <h1 className="display" style={{ fontSize: 'clamp(2rem, 5vw, 2.8rem)', fontWeight: 700, marginBottom: 10 }}>Sign in</h1>
          <p style={{ color: 'var(--ink-3)', fontSize: 15 }}>Welcome back to 7OHYEA.</p>
        </div>

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {error && (
            <div style={{ background: 'var(--warn-bg)', color: 'var(--warn)', padding: '12px 16px', borderRadius: 'var(--r-sm)', fontSize: 14 }}>
              {error}
            </div>
          )}
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--ink-2)' }}>Email</label>
            <input
              type="email" required value={email} onChange={e => setEmail(e.target.value)}
              placeholder="you@email.com"
              style={{
                width: '100%', padding: '12px 14px', borderRadius: 'var(--r-sm)',
                border: '1px solid var(--line)', background: 'var(--card)',
                color: 'var(--ink)', fontSize: 15, outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--ink-2)' }}>Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'} required value={password} onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{
                  width: '100%', padding: '12px 44px 12px 14px', borderRadius: 'var(--r-sm)',
                  border: '1px solid var(--line)', background: 'var(--card)',
                  color: 'var(--ink)', fontSize: 15, outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(s => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                style={{
                  position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                  display: 'grid', placeItems: 'center', width: 34, height: 34,
                  background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-3)', padding: 0,
                }}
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
          <button type="submit" className="btn btn-primary btn-block" disabled={loading} style={{ marginTop: 8 }}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: 24, fontSize: 14, color: 'var(--ink-3)' }}>
          Don&apos;t have an account?{' '}
          <Link href="/account/register" style={{ color: 'var(--forest)', fontWeight: 600 }}>Create one</Link>
        </p>
        <p style={{ textAlign: 'center', marginTop: 12, fontSize: 14 }}>
          <Link href="/account/forgot-password" style={{ color: 'var(--ink-3)' }}>Forgot password?</Link>
        </p>
      </div>
    </div>
  );
}
