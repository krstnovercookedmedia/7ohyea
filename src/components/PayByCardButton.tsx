'use client';

import { useEffect, useState } from 'react';

/**
 * "Pay by card" — opens Square's hosted page in a new tab, and copies the amount
 * on the way out.
 *
 * 🔴 **It copies the AMOUNT, not the order number** (client, 2026-09-09: there
 * is nowhere to put an order number on Square's hosted page, and the cardholder
 * name has matched the order name every time so far). The order number used to
 * be the copied value on the reasoning that it was the one thing nobody can
 * retype from memory — true, and beside the point once there is no field to
 * paste it into. The amount is now the only value the customer has to key in by
 * hand, and keying it wrong is an underpayment to chase, so that is what goes on
 * the clipboard. It is copied unformatted (`47.53`, no `$` and no ` CAD`)
 * because it is pasted into a number field.
 *
 * ## Why this isn't just an anchor with target="_blank"
 *
 * `target="_blank"` is a request, not an instruction. In-app browsers — the
 * webview you get tapping a link inside Instagram, Facebook, Slack or a mail
 * client — routinely ignore it and reuse the same view. The customer then lands
 * on Square with the amount gone from the screen, and Square's hosted link takes
 * a customer-entered amount, so that is the one thing they still have to read off
 * this page. Removing the order number narrowed this problem; it did not remove
 * it.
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

export default function PayByCardButton({ amount, orderNumber }: { amount: number; orderNumber?: string }) {
  const [copied, setCopied] = useState(false);
  const [inApp, setInApp] = useState(false);

  // 🔴 ONE expression, read by all three routes out of this component — the
  // `window.open`, the same-tab fallback and the real `href`. Three copies is
  // the `trackingUrl()` failure on a control whose whole job is to reach the
  // payment page, and the one that would drift is whichever is used least.
  //
  // `?order=` is what lets `/pay` check whether this order is already paid and
  // mint a link with the amount already filled in. It is OPTIONAL: without it
  // the route behaves exactly as it has for months.
  const href = orderNumber ? `/pay?order=${encodeURIComponent(orderNumber)}` : '/pay';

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
      opened = window.open(href, '_blank');
      if (opened) opened.opener = null;
    } catch {
      opened = null;
    }

    // Fire-and-forget: the amount is the only value they have to key in on the
    // payment page, so it is the one worth putting on the clipboard. Unformatted
    // — it goes into a number field.
    try {
      void navigator.clipboard?.writeText(amount.toFixed(2)).then(
        () => setCopied(true),
        () => { /* a failed copy must not stop the payment */ },
      );
    } catch { /* no clipboard here; the Copy buttons above still work */ }

    // Only when the new tab was actually refused. Doing both would navigate away
    // from the details as well as opening them, which is the bug this exists for.
    if (!opened) window.location.href = href;
  };

  return (
    <>
      {/* Still a real anchor with a real href: middle-click, long-press
          "open in new tab", and a crawler all keep working, and it degrades to a
          plain navigation if JavaScript hasn't loaded yet. */}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={pay}
        className="btn btn-primary btn-block"
        style={{ textAlign: 'center' }}
      >
        Pay ${amount.toFixed(2)} by card →
      </a>

      {/* Empty until the amount is actually copied (owner's call, 2026-08-17:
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
          ? <span style={{ color: 'var(--forest)', fontWeight: 700 }}>Amount copied — paste it into the payment page.</span>
          : null}
      </p>

      {inApp && (
        <p style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.55, marginTop: 8, padding: '10px 12px', background: 'var(--warn-bg)', border: '1px solid var(--warn)', borderRadius: 'var(--r-sm)' }}>
          You&apos;re browsing inside another app, which may open the payment page over this one.
          If that happens, use its menu to open this page in your normal browser first — or copy the
          amount above before you tap Pay.
        </p>
      )}
    </>
  );
}
