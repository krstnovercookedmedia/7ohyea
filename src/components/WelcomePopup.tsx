'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { isMarkedSubscribed, looksLikeEmail, markSubscribed } from '@/lib/newsletterClient';
import { WELCOME_POPUP_COPY } from '@/lib/welcomeOfferCopy';
import { POPUP_KEYS, isExitIntent, msUntilTimed, popupEligible } from '@/lib/welcomePopupRules';
import { signups } from '@/lib/track';

/**
 * The first-order popup (owner's to-do, 2026-10-22). WHEN it may appear is
 * decided by `welcomePopupRules.ts`; this file only gathers the inputs, arms
 * the triggers and renders.
 *
 * Accessibility, because a modal that traps a keyboard user is worse than no
 * modal: a labelled `role="dialog"` with `aria-modal`, focus moved INTO it on
 * open and back to where it was on close, Escape and the backdrop both close
 * it, and Tab cycles inside it.
 *
 * ⚠️ Nothing renders until an effect has read storage. `localStorage` does not
 * exist on the server, and deciding during render would paint one thing there
 * and another on the client — the `blogView.ts` hydration trap.
 *
 * ⚠️ Every storage read and write is wrapped: a browser that blocks site data
 * throws on `getItem` itself, and an exception here must cost the popup, never
 * the page.
 */
function readNum(store: 'local' | 'session', key: string): number | null {
  try {
    const v = (store === 'local' ? localStorage : sessionStorage).getItem(key);
    const n = v == null ? NaN : Number(v);
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
}
function write(store: 'local' | 'session', key: string, value: string) {
  try { (store === 'local' ? localStorage : sessionStorage).setItem(key, value); } catch { /* blocked */ }
}

export default function WelcomePopup({ ageVerified }: { ageVerified: boolean }) {
  const pathname = usePathname();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'existing' | 'used'>('idle');
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const show = useCallback(() => {
    write('session', POPUP_KEYS.shownThisSession, '1');
    returnFocus.current = document.activeElement as HTMLElement | null;
    setOpen(true);
  }, []);

  // Arm the triggers.
  useEffect(() => {
    if (open) return;
    const now = Date.now();
    let start = readNum('session', POPUP_KEYS.sessionStart);
    if (start == null) { start = now; write('session', POPUP_KEYS.sessionStart, String(now)); }
    const eligible = popupEligible({
      pathname,
      ageVerified,
      subscribed: isMarkedSubscribed(),
      shownThisSession: readNum('session', POPUP_KEYS.shownThisSession) === 1,
      snoozedAt: readNum('local', POPUP_KEYS.snoozedAt),
      now,
    });
    if (!eligible) return;

    const timer = window.setTimeout(show, msUntilTimed(start, now));
    const desktop = window.matchMedia?.('(pointer: fine) and (min-width: 769px)').matches;
    const onOut = (e: MouseEvent) => { if (isExitIntent(e)) show(); };
    if (desktop) document.addEventListener('mouseout', onOut);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mouseout', onOut);
    };
  }, [pathname, ageVerified, open, show]);

  const close = useCallback(() => {
    // A close is a snooze, whatever happened inside: someone who subscribed is
    // filtered by the subscribed flag anyway, and someone who said no should
    // not be asked again next page.
    write('local', POPUP_KEYS.snoozedAt, String(Date.now()));
    setOpen(false);
    returnFocus.current?.focus?.();
  }, []);

  // Focus in, Escape out, Tab kept inside.
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const els = dialogRef.current.querySelectorAll<HTMLElement>('button, input, a[href]');
      if (!els.length) return;
      const first = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === 'sending') return;
    if (!looksLikeEmail(email)) { setError('Please enter a valid email address.'); return; }
    setError('');
    setState('sending');
    try {
      const res = await fetch('/api/welcome-offer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const d = await res.json().catch(() => ({} as { error?: string; result?: string }));
      if (!res.ok) { setState('idle'); setError(d.error || "We couldn't save that just now. Please try again."); return; }
      // Every 2xx means they are now on the list — the code is a separate
      // question. Counted as a signup on all three.
      markSubscribed();
      signups.newsletter('popup');
      setState(d.result === 'existing' ? 'existing' : d.result === 'used' ? 'used' : 'sent');
    } catch {
      setState('idle');
      setError("Couldn't reach us. Please check your connection and try again.");
    }
  };

  const finished = state === 'sent' || state === 'existing' || state === 'used';
  const message = state === 'sent' ? WELCOME_POPUP_COPY.done
    : state === 'existing' ? WELCOME_POPUP_COPY.existing
    : state === 'used' ? WELCOME_POPUP_COPY.used : '';

  return (
    <div className="welcome-pop-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialogRef} className="welcome-pop" role="dialog" aria-modal="true" aria-labelledby={`${id}-h`}>
        <button type="button" className="welcome-pop-x" onClick={close} aria-label="Close">×</button>
        <p className="welcome-pop-eyebrow">{WELCOME_POPUP_COPY.eyebrow}</p>
        <h2 id={`${id}-h`} className="welcome-pop-h">{WELCOME_POPUP_COPY.heading}</h2>
        {finished ? (
          <>
            <p className="welcome-pop-body" role="status">{message}</p>
            <button type="button" className="btn btn-primary btn-block" onClick={close}>Keep shopping</button>
          </>
        ) : (
          <>
            <p className="welcome-pop-body">{WELCOME_POPUP_COPY.body}</p>
            <form onSubmit={submit} noValidate className="welcome-pop-form">
              <label htmlFor={`${id}-email`} className="sr-only">Email address</label>
              <input
                ref={inputRef}
                id={`${id}-email`}
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={e => { setEmail(e.target.value); if (error) setError(''); }}
                placeholder="you@example.com"
                className="nl-inline-input welcome-pop-input"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-err` : `${id}-fine`}
              />
              <button type="submit" className="btn btn-primary btn-block" disabled={state === 'sending'}>
                {state === 'sending' ? 'Sending…' : 'Email me my code'}
              </button>
            </form>
            {error
              ? <p id={`${id}-err`} className="welcome-pop-error" role="alert">{error}</p>
              : <p id={`${id}-fine`} className="welcome-pop-fine">{WELCOME_POPUP_COPY.fine}</p>}
            <button type="button" className="welcome-pop-no" onClick={close}>No thanks</button>
          </>
        )}
      </div>
    </div>
  );
}
