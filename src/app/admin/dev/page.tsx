'use client';
/**
 * The developer panel — a separate page from `/admin`, not a set of tabs inside it.
 *
 * 🔴 Why its own route (owner's decision, 2026-09-02). Carrier diagnostics and
 * the error log are developer surfaces and the owner does not want them in their
 * daily admin. As tabs, hiding them meant gating the nav, gating the render, and
 * answering `/admin#shipping` with a deliberately vague "Nothing here" — three
 * mechanisms to keep one thing invisible, and a screen that misled the owner by
 * design. On its own route those tabs simply do not exist in the shop panel, so
 * there is nothing to conceal and nothing to explain away.
 *
 * The permission model behind it is unchanged and is what actually enforces
 * this: `DEV_SECTIONS` is absent from `ALL_SECTIONS`, so the owner's session
 * cannot hold it, and every route these screens call checks for it server-side.
 * This page hiding a button would be cosmetic.
 */
import { useState, useEffect, useCallback } from 'react';
import { adminLogin, setAdminKey, clearAdminKey, getAdminKey } from '@/lib/adminClient';
import { DEV_SECTIONS } from '@/lib/adminSections';
import ErrorBoundary from '@/components/ErrorBoundary';
import { DevOverview, ShippingSection, ErrorLogCard, type DevView } from './DevPanel';

const VIEWS: { id: DevView; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'shipping', label: 'Shipping' },
  { id: 'errors',   label: 'Errors' },
];

/** Does this session actually hold the developer sections? */
function isDevSession(perms: string[]): boolean {
  return DEV_SECTIONS.every(s => perms.includes(s));
}

export default function DevPage() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<DevView>('overview');

  // Restore a session on reload. Read lazily rather than in render: the panel is
  // client-only, and touching sessionStorage during render is impure.
  useEffect(() => {
    try {
      const perms: string[] = JSON.parse(sessionStorage.getItem('7oh_admin_perms') || '[]');
      if (getAdminKey() && isDevSession(perms)) setAuthed(true);
    } catch { /* ignore */ }
    setReady(true);
  }, []);

  // The hash carries the view so a reload keeps its place — the same reason the
  // shop panel does it. Most of these screens only fetch on mount, so reloading
  // is a normal part of working one.
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.replace('#', '');
      if (VIEWS.some(v => v.id === h)) setView(h as DevView);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const go = useCallback((v: DevView) => {
    setView(v);
    try { history.replaceState(null, '', `#${v}`); } catch { /* ignore */ }
  }, []);

  const signIn = async () => {
    if (!pw || busy) return;
    setBusy(true);
    setError('');
    const body = await adminLogin(pw, '', 'dev');
    if (body.token && isDevSession(body.perms || [])) {
      setAdminKey(body.token);
      try {
        sessionStorage.setItem('7oh_admin_perms', JSON.stringify(body.perms || []));
        sessionStorage.setItem('7oh_admin_name', String(body.name || ''));
        sessionStorage.setItem('7oh_admin_owner', body.owner ? '1' : '0');
      } catch { /* ignore */ }
      setAuthed(true);
    } else {
      // Deliberately the same message whether the password was wrong or simply
      // the owner's. Telling someone "that credential works, but not here" is
      // how you confirm to a prober that they have found a real password.
      setError(body.error || 'Incorrect password.');
      setPw('');
    }
    setBusy(false);
  };

  const signOut = () => {
    clearAdminKey();
    setAuthed(false);
    setPw('');
  };

  // Nothing until the session check has run, or a valid session flashes the
  // login screen on every reload.
  if (!ready) return null;

  if (!authed) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'var(--forest-darker)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ background: 'var(--card)', borderRadius: 'var(--r-xl)', padding: 40, maxWidth: 360, width: '100%', boxShadow: 'var(--sh-3)' }}>
          {/* Neutral on purpose. Anyone who lands here should learn nothing
              beyond "there is a password", and the wording must not read as an
              invitation to guess at what it opens. */}
          <div style={{ marginBottom: 26, textAlign: 'center' }}>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-4)', letterSpacing: '.12em', textTransform: 'uppercase' }}>
              Diagnostics
            </span>
          </div>
          <label style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }} htmlFor="dev-pw">Password</label>
          <div style={{ position: 'relative' }}>
            <input
              id="dev-pw"
              type={showPw ? 'text' : 'password'}
              value={pw}
              onChange={e => { setPw(e.target.value); setError(''); }}
              onKeyDown={e => { if (e.key === 'Enter') signIn(); }}
              autoComplete="current-password"
              autoFocus
              style={{ width: '100%', padding: '12px 52px 12px 16px', fontFamily: 'var(--sans)', fontSize: 15, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }}
            />
            <button
              type="button"
              onClick={() => setShowPw(s => !s)}
              tabIndex={-1}
              aria-label={showPw ? 'Hide password' : 'Show password'}
              style={{ position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {showPw
                  ? <><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" /><line x1="1" y1="1" x2="23" y2="23" /></>
                  : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>}
              </svg>
            </button>
          </div>
          {error && <p role="alert" style={{ fontSize: 13, color: 'var(--warn)', margin: '12px 0 0' }}>{error}</p>}
          <button className="btn btn-primary btn-block" style={{ marginTop: 16 }} onClick={signIn} disabled={busy}>
            {busy ? 'Checking…' : 'Sign in'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--paper-2)' }}>
      <header style={{ background: 'var(--forest-darker)', padding: '14px 22px', display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
        <span className="display" style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>
          <span style={{ color: '#df413f' }}>7OH</span>YEA
        </span>
        <span className="mono" style={{ fontSize: 10.5, color: 'var(--sage)', letterSpacing: '.1em', textTransform: 'uppercase' }}>
          Diagnostics
        </span>
        {/* Real links, not a tab strip of buttons: this is a page, and its views
            deserve URLs you can bookmark and share in a message. */}
        <nav style={{ display: 'flex', gap: 4, marginLeft: 'auto', flexWrap: 'wrap' }}>
          {VIEWS.map(v => (
            <button
              key={v.id}
              onClick={() => go(v.id)}
              aria-current={view === v.id ? 'page' : undefined}
              style={{
                font: 'inherit', fontSize: 13, fontWeight: 600, padding: '7px 14px', borderRadius: 999,
                cursor: 'pointer', border: 'none',
                background: view === v.id ? 'rgba(255,255,255,.14)' : 'transparent',
                color: view === v.id ? '#fff' : 'var(--sage)',
              }}
            >
              {v.label}
            </button>
          ))}
          <button
            onClick={signOut}
            style={{ font: 'inherit', fontSize: 13, padding: '7px 14px', borderRadius: 999, cursor: 'pointer', border: 'none', background: 'transparent', color: 'var(--sage)' }}
          >
            Sign out
          </button>
        </nav>
      </header>

      <main style={{ padding: '26px 22px 64px', maxWidth: 1100, margin: '0 auto' }}>
        {/* Keyed on the view for the same reason the shop panel keys its
            boundary on the tab: without it a thrown section stays latched and
            every view visited afterwards renders the fallback too. */}
        <ErrorBoundary key={view} fallback={
          <div className="card" style={{ padding: 36, textAlign: 'center' }}>
            <h2 style={{ fontSize: 17, marginBottom: 8 }}>This view couldn&apos;t load</h2>
            <p style={{ fontSize: 14, color: 'var(--ink-3)', margin: '0 0 16px' }}>
              Something went wrong rendering <strong>{view}</strong>. The other views still work.
            </p>
            <button className="btn btn-ghost btn-sm" onClick={() => location.reload()}>Reload</button>
          </div>
        }>
          {view === 'overview' && <DevOverview onNavigate={go} />}
          {view === 'shipping' && <ShippingSection />}
          {view === 'errors'   && <ErrorLogCard />}
        </ErrorBoundary>
      </main>
    </div>
  );
}
