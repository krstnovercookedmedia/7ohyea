'use client';

import { useId, useState } from 'react';
import { looksLikeEmail } from '@/lib/newsletterClient';
import { RESTOCK_COPY } from '@/lib/restockAlert';
import { signups } from '@/lib/track';

/**
 * "Notify me when it's back", in the buy card of an out-of-stock product —
 * where "Buy it now" would otherwise sit. See `restockAlert.ts`.
 *
 * ⚠️ It says, in its own fine print, that this is NOT a newsletter signup.
 * The customer asked for one email about one product, and that is all they
 * get; the line saying so is what makes leaving an address here an easy yes.
 *
 * 🔴 `res.ok` is read and the server's own message shown on failure — the
 * newsletter panel's "you're subscribed" over a 500 is exactly the bug this
 * must not repeat. "Already in stock" (another tab, or a restock a minute ago)
 * is a separate answer, because "we'll email you" would then be false.
 */
export default function RestockNotify({ productId }: { productId: string }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'instock'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === 'sending') return;
    if (!looksLikeEmail(email)) { setError('Please enter a valid email address.'); return; }
    setError('');
    setState('sending');
    try {
      const res = await fetch('/api/restock-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), product_id: productId }),
      });
      const d = await res.json().catch(() => ({} as { error?: string; inStock?: boolean }));
      if (!res.ok) { setState('idle'); setError(d.error || "We couldn't save that just now. Please try again."); return; }
      if (d.inStock) { setState('instock'); return; }
      signups.restockAlert(productId);
      setState('done');
    } catch {
      setState('idle');
      setError("Couldn't reach us. Please check your connection and try again.");
    }
  };

  return (
    <div className="nl-inline nl-inline-light nl-inline-card" style={{ marginTop: 12 }}>
      <label htmlFor={`${id}-email`} className="nl-inline-title">{RESTOCK_COPY.heading}</label>
      {state === 'done' ? (
        <p className="nl-inline-done" role="status">✓ {RESTOCK_COPY.done}</p>
      ) : state === 'instock' ? (
        <p className="nl-inline-done" role="status">Good news — it&apos;s back in stock now. Refresh the page to order.</p>
      ) : (
        <form onSubmit={submit} className="nl-inline-form" noValidate>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={e => { setEmail(e.target.value); if (error) setError(''); }}
            placeholder="you@example.com"
            className="nl-inline-input"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-err` : `${id}-fine`}
          />
          <button type="submit" className="btn btn-primary nl-inline-btn" disabled={state === 'sending'}>
            {state === 'sending' ? 'Saving…' : 'Notify me'}
          </button>
        </form>
      )}
      {error
        ? <p id={`${id}-err`} className="nl-inline-error" role="alert">{error}</p>
        : (state === 'idle' || state === 'sending') && <p id={`${id}-fine`} className="nl-inline-fine">{RESTOCK_COPY.fine}</p>}
    </div>
  );
}
