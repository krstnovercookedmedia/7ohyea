'use client';

import { useEffect, useState } from 'react';

/**
 * "Pay by card" — opens Square's hosted page in a new tab, and copies the order
 * number on the way out.
 *
 * ## Why this isn't just an anchor with target="_blank"
 *
 * `target="_blank"` is a request, not an instruction. In-app browsers — the
 * webview you get tapping a link inside Instagram, Facebook, Slack or a mail
 * client — routinely ignore it and reuse the same view. The customer then lands
 * on Square with the amount and order number gone from the screen, and those are
 * exactly the two things they have to type in: Square's hosted link takes a
 * customer-entered amount and carries no order reference of its own, so the note
 * field is the only thing tying the payment back to an order.
 *
 * So the click calls `window.open` explicitly, and falls back to a same-tab
 * navigation only when that is refused — never both.
 *
 * ## Two ordering constraints, both load-bearing
 *
 * 1. `window.open` must be called **synchronously inside the handler**. Awaiting
 *    the clipboard write first hands control back to the event loop, the browser
 *    stops treating the call as user-initiated, and the popup blocker kills it.
 *    The copy is fired afterwards, unawaited.
 * 2. **Do not pass `'noopener'` in the features string.** Several browsers return
 *    `null` from `window.open` when it is present, *even on success* — which
 *    would make the fallback fire and navigate this tab as well, so the customer
 *    loses the details anyway. `opener = null` on the returned window achieves
 *    the same isolation with a usable return value.
 */

/** Webviews that are known to swallow target="_blank". */
const IN_APP = /\b(FBAN|FBAV|FB_IAB|Instagram|Line\/|Twitter|Snapchat|Pinterest|LinkedInApp|WhatsApp|GSA)\b|; wv\)/i;

export default function PayByCardButton({ amount, orderNumber }: { amount: number; orderNumber: string }) {
  const [copied, setCopied] = useState(false);
  const [inApp, setInApp] = useState(false);

  // After mount only — the user agent is not available during server rendering,
  // and branching on it in the markup would be a hydration mismatch.
  useEffect(() => {
    try { setInApp(IN_APP.test(navigator.userAgent || '')); } catch { /* leave false */ }
  }, []);

  const pay = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();

    // Synchronous, and without 'noopener' — see the note above.
    let opened: Window | null = null;
    try {
      opened = window.open('/pay', '_blank');
      if (opened) opened.opener = null;
    } catch {
      opened = null;
    }

    // Fire-and-forget: the order number is the value they cannot retype from
    // memory, so it is the one worth putting on the clipboard.
    try {
      void navigator.clipboard?.writeText(orderNumber).then(
        () => setCopied(true),
        () => { /* a failed copy must not stop the payment */ },
      );
    } catch { /* no clipboard here; the Copy buttons above still work */ }

    // Only when the new tab was actually refused. Doing both would navigate away
    // from the details as well as opening them, which is the bug this exists for.
    if (!opened) window.location.href = '/pay';
  };

  return (
    <>
      {/* Still a real anchor with a real href: middle-click, long-press
          "open in new tab", and a crawler all keep working, and it degrades to a
          plain navigation if JavaScript hasn't loaded yet. */}
      <a
        href="/pay"
        target="_blank"
        rel="noopener noreferrer"
        onClick={pay}
        className="btn btn-primary btn-block"
        style={{ textAlign: 'center' }}
      >
        Pay ${amount.toFixed(2)} by card →
      </a>

      {/* Empty until the order number is actually copied (owner's call, 2026-08-17:
          the standing "Opens in a new tab so these details stay on screen." line
          was noise on a button whose label already says what it does).

          The element stays MOUNTED while empty rather than being rendered
          conditionally: an aria-live region has to be in the DOM before its
          content changes, or the screen reader has nothing to watch and the
          "copied" confirmation is announced to nobody. An empty <p> generates no
          line box, so it costs no height — but the margin would still show as an
          8px gap, hence the conditional margin. */}
      <p aria-live="polite" style={{ fontSize: 12.5, color: 'var(--ink-3)', textAlign: 'center', marginTop: copied ? 8 : 0, lineHeight: 1.5 }}>
        {copied
          ? <span style={{ color: 'var(--forest)', fontWeight: 700 }}>Order number copied — paste it into Square&apos;s note field.</span>
          : null}
      </p>

      {inApp && (
        <p style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.55, marginTop: 8, padding: '10px 12px', background: 'var(--warn-bg)', border: '1px solid var(--warn)', borderRadius: 'var(--r-sm)' }}>
          You&apos;re browsing inside another app, which may open the payment page over this one.
          If that happens, use its menu to open this page in your normal browser first — or copy the
          amount and order number above before you tap Pay.
        </p>
      )}
    </>
  );
}
