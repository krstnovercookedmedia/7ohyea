'use client';

import { useRef, useState } from 'react';

/**
 * A payment detail with a copy button — amount, order number, e-Transfer address.
 *
 * These values are retyped by hand into a bank app or a hosted payment page, and
 * a typo in either one costs real money to unpick: a wrong amount is an
 * underpayment to chase, a wrong order number is a payment that can't be matched
 * to an order at all. The card link in particular carries no order reference of
 * its own, so the note field the customer types is the only thing tying a
 * payment back to an order.
 *
 * ## "Copied" is never shown unless it copied
 *
 * The clipboard write can fail — an insecure context, a locked-down webview, a
 * permission prompt someone dismissed. Reporting success anyway is worse than
 * showing nothing, because the customer pastes whatever was in the clipboard
 * before and doesn't check. So the state only flips after the write resolves,
 * and a failure falls back to selecting the text so it can be copied by hand.
 */

interface Props {
  label: string;
  value: string;
  /** 'dark' for the green e-Transfer panel, 'light' for cards on paper. */
  tone?: 'light' | 'dark';
  /** Monospace the value — right for order numbers, wrong for amounts. */
  mono?: boolean;
}

async function writeToClipboard(text: string): Promise<boolean> {
  try {
    // Only available in a secure context; absent entirely in some webviews.
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path rather than giving up.
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    // Off-screen rather than hidden: a display:none element cannot be selected.
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    el.setAttribute('readonly', '');
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export default function CopyField({ label, value, tone = 'light', mono = false }: Props) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const valueRef = useRef<HTMLDivElement>(null);
  const dark = tone === 'dark';

  const copy = async () => {
    const ok = await writeToClipboard(value);
    if (!ok && valueRef.current) {
      // The button now says "Select it", so actually select it — otherwise the
      // label instructs the customer to do something the page didn't do.
      const range = document.createRange();
      range.selectNodeContents(valueRef.current);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    setState(ok ? 'copied' : 'failed');
    setTimeout(() => setState('idle'), ok ? 1600 : 3200);
  };

  return (
    <div style={{
      padding: dark ? '12px 14px' : '11px 12px 11px 14px',
      background: dark ? 'rgba(255,255,255,.12)' : 'var(--paper-2)',
      border: dark ? 'none' : '1px solid var(--line)',
      borderRadius: 'var(--r-sm)',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
    }}>
      {/* minWidth 0 so a long value truncates instead of pushing the button off
          the right edge of a phone — the same flex trap as the checkout row. */}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{
          fontSize: 11,
          color: dark ? 'rgba(255,255,255,.6)' : 'var(--ink-3)',
          marginBottom: 3,
          fontFamily: 'var(--mono)',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
        }}>{label}</div>
        <div
          ref={valueRef}
          className={mono ? 'mono' : 'display'}
          style={{
            fontSize: dark ? 18 : 17,
            fontWeight: 700,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >{value}</div>
      </div>

      <button
        type="button"
        onClick={copy}
        /* Names the field: "Copy" repeated down three rows tells a screen-reader
           user nothing about which value they are about to copy. */
        aria-label={`Copy ${label.toLowerCase()}`}
        style={{
          flex: '0 0 auto',
          minWidth: 66,
          minHeight: 40,
          padding: '8px 12px',
          borderRadius: 'var(--r-pill)',
          border: `1px solid ${dark ? 'rgba(255,255,255,.35)' : 'var(--line)'}`,
          background: dark ? 'rgba(255,255,255,.14)' : 'var(--card)',
          color: state === 'failed'
            ? (dark ? '#ffd9d8' : 'var(--warn)')
            : state === 'copied'
              ? (dark ? '#ffffff' : 'var(--forest)')
              : (dark ? 'rgba(255,255,255,.92)' : 'var(--ink-2)'),
          fontSize: 12.5,
          fontWeight: 700,
          cursor: 'pointer',
          transition: 'color .15s, border-color .15s',
        }}
      >
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Select it' : 'Copy'}
      </button>

      {/* Announced to screen readers without stealing focus. */}
      <span aria-live="polite" className="sr-only">
        {state === 'copied' ? `${label} copied` : state === 'failed' ? `Could not copy ${label}. Select the text to copy it.` : ''}
      </span>
    </div>
  );
}
