'use client';

import { useId, useState } from 'react';
import { subscribeToNewsletter } from '@/lib/newsletterClient';
import { SIGNUP_BENEFIT, SIGNUP_DONE, SIGNUP_FINE_PRINT } from '@/lib/signupCopy';
import type { SignupPlacement } from '@/lib/track';

/**
 * A small signup form for the places the big red panel is too much
 * (owner's to-do, 2026-10-22: "Signup form on product pages, cart, blog posts
 * and footer, not just the homepage").
 *
 * `NewsletterSignup` stays the home page's and /shop's panel; this is its
 * one-line sibling. Both go through `subscribeToNewsletter`, so they cannot
 * disagree about what "subscribed" means or what gets counted in GA4.
 *
 * `tone="dark"` is for the footer, which sits on `--forest-darker`; everything
 * else is on a light page. The two differ only in colour — every dimension is
 * a class in globals.css (`.nl-inline*`), because an inline size cannot be
 * reached by the phone breakpoint that stacks the field over the button. That
 * is the trap this repo has recorded eight times (`.buy-row`, `.nl-copy`, …).
 *
 * ⚠️ The label is real and linked to the input by id. A placeholder is not a
 * label: it vanishes on the first keystroke and most screen readers treat it
 * as optional.
 */
export default function NewsletterInline({
  placement,
  tone = 'light',
  title = SIGNUP_BENEFIT,
}: {
  placement: SignupPlacement;
  tone?: 'light' | 'dark';
  title?: string;
}) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === 'sending') return;
    setError('');
    setState('sending');
    const r = await subscribeToNewsletter(email, placement);
    if (r.ok) setState('done');
    else { setState('idle'); setError(r.error); }
  };

  return (
    <div className={`nl-inline nl-inline-${tone}`}>
      <label htmlFor={`${id}-email`} className="nl-inline-title">{title}</label>
      {state === 'done' ? (
        <p className="nl-inline-done" role="status">✓ {SIGNUP_DONE}</p>
      ) : (
        <form onSubmit={submit} className="nl-inline-form" noValidate>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={e => { setEmail(e.target.value); if (error) setError(''); }}
            placeholder="you@example.com"
            className="nl-inline-input"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-err` : `${id}-fine`}
          />
          <button type="submit" className="btn btn-primary nl-inline-btn" disabled={state === 'sending'}>
            {state === 'sending' ? 'Joining…' : 'Join'}
          </button>
        </form>
      )}
      {error
        ? <p id={`${id}-err`} className="nl-inline-error" role="alert">{error}</p>
        : state !== 'done' && <p id={`${id}-fine`} className="nl-inline-fine">{SIGNUP_FINE_PRINT}</p>}
    </div>
  );
}
