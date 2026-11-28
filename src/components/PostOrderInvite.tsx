'use client';

import { useEffect, useState } from 'react';
import { isMarkedSubscribed, subscribeToNewsletter } from '@/lib/newsletterClient';
import { SIGNUP_DONE, SIGNUP_INVITE } from '@/lib/signupCopy';

/**
 * The invite on the order-placed screen, for buyers who left the checkout box
 * unticked (owner's to-do, 2026-10-22).
 *
 * 🔴 ONE CLICK, AND THE CLICK IS THE CONSENT. The box at checkout is unticked
 * by law (CASL wants express consent, and a pre-ticked box is not), so most
 * buyers pass it. Asking again *after* the order, as a button that names the
 * address it will add, is express consent in its own right — the customer
 * presses a button saying "add me" — and it reaches them at the one moment
 * they are certain they like the store. Nothing is pre-selected and nothing
 * happens without the press.
 *
 * ⚠️ Rendered ONLY when the order says the box was NOT ticked
 * (`subscribed === false`). An order saved before this existed carries no
 * value at all, and asking that customer is a guess about something they may
 * already have answered — so `undefined` shows nothing.
 *
 * ⚠️ It also hides when THIS browser has already signed up, read AFTER MOUNT.
 * `localStorage` does not exist during server rendering, so reading it during
 * render paints one thing on the server and another on the client — the
 * `blogView.ts` hydration trap.
 *
 * ⚠️ It sits BELOW the payment instructions. Those are the job of this screen;
 * an unpaid order is an order the store does not have.
 */
export default function PostOrderInvite({ email, subscribed }: { email: string; subscribed?: boolean }) {
  const [hidden, setHidden] = useState(true);
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    if (subscribed === false && email && !isMarkedSubscribed()) setHidden(false);
  }, [subscribed, email]);

  if (hidden) return null;

  const join = async () => {
    if (state === 'sending') return;
    setError('');
    setState('sending');
    const r = await subscribeToNewsletter(email, 'thank_you');
    if (r.ok) setState('done');
    else { setState('idle'); setError(r.error); }
  };

  return (
    <div className="nl-inline-card" style={{ marginBottom: 24 }}>
      {state === 'done' ? (
        <p className="nl-inline-done" role="status" style={{ color: 'var(--ink)' }}>✓ {SIGNUP_DONE}</p>
      ) : (
        <>
          {/* SIGNUP_INVITE, not `{SIGNUP_BENEFIT}?`: the benefit line is first
              person ("Email me about…") because it labels a tickbox, and with a
              "?" glued on it read as the customer asking the shop. */}
          <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)', marginBottom: 4 }}>{SIGNUP_INVITE}</p>
          <p style={{ fontSize: 13.5, color: 'var(--ink-3)', lineHeight: 1.5, marginBottom: 12 }}>
            One click adds <strong style={{ color: 'var(--ink)', overflowWrap: 'anywhere' }}>{email}</strong> to our list.
            Unsubscribe from any email in one click.
          </p>
          <button type="button" className="btn btn-primary" onClick={join} disabled={state === 'sending'}>
            {state === 'sending' ? 'Adding…' : 'Yes, add me'}
          </button>
          {error && <p className="nl-inline-error" role="alert" style={{ color: 'var(--forest-text)', marginTop: 8 }}>{error}</p>}
        </>
      )}
    </div>
  );
}
