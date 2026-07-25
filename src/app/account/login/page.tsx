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
            <input
              type="password" required value={password} onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              style={{
                width: '100%', padding: '12px 14px', borderRadius: 'var(--r-sm)',
                border: '1px solid var(--line)', background: 'var(--card)',
                color: 'var(--ink)', fontSize: 15, outline: 'none',
                boxSizing: 'border-box',
              }}
            />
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
