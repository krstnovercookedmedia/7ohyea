'use client';

import { useEffect, useState } from 'react';
import { fetchWithTimeout } from './fetchTimeout';
import { ETRANSFER_DEFAULTS, type EtransferPayment } from './etransferPayment';

// One implementation, read by `/cart`, `/account/orders/[id]` and `/account`.
//
// 🔑 **Three copies of this fetch would eventually disagree about the password
// a customer is told to type into their bank** — the `trackingUrl()` failure
// this codebase has already paid for five times, on the one value where being
// wrong means the money cannot be claimed.

export interface EtransferPaymentState {
  pay: EtransferPayment;
  /**
   * 🔴 **The gate the surfaces render on, and it means "settled", not
   * "succeeded".** It flips true whether the request worked, failed or timed
   * out — so a dead endpoint costs one 4s wait and then the defaults, never a
   * field that is missing for ever.
   *
   * 🔴 **What it really buys is that the value NEVER CHANGES UNDER THE
   * CUSTOMER.** Rendering the default immediately and swapping it when the
   * response lands is the obvious shape and is the dangerous one: somebody who
   * copied the first value sends money against a password the store has since
   * changed, and nothing on their screen or ours ever says so. A field that
   * appears a moment late is free; a field that silently rewrites itself is
   * not.
   */
  ready: boolean;
  /**
   * True only when the values came back from `/api/payment-info`, never when
   * they are the compiled-in fallback.
   *
   * 🔴 **The site-wide banner renders on this, not on `ready`.** `/api/` is
   * disallowed in robots.txt, so a crawler rendering the page cannot fetch it
   * and the banner never appears to a search engine. Falling back to the
   * defaults there would print the password into every crawled page.
   */
  fromServer: boolean;
}

export function useEtransferPayment(): EtransferPaymentState {
  const [pay, setPay] = useState<EtransferPayment>(ETRANSFER_DEFAULTS);
  const [ready, setReady] = useState(false);
  const [fromServer, setFromServer] = useState(false);

  useEffect(() => {
    let live = true;
    // ⚠️ Fetched on MOUNT, not when the panel appears. On `/cart` the panel is
    // rendered after the order POST returns, so a mount-time request has
    // normally landed by then and the fields are there on the first paint.
    fetchWithTimeout('/api/payment-info')
      .then(r => (r.ok ? r.json() : null))
      .then((d: Partial<EtransferPayment> | null) => {
        if (!live || !d) return;
        // Defensive per field: an older deployment, a truncated body or a
        // renamed key must leave the compiled-in value standing rather than
        // blanking the one line the customer has to retype.
        setPay({
          autodeposit: typeof d.autodeposit === 'boolean' ? d.autodeposit : ETRANSFER_DEFAULTS.autodeposit,
          question: typeof d.question === 'string' && d.question.trim() ? d.question.trim() : ETRANSFER_DEFAULTS.question,
          answer: typeof d.answer === 'string' && d.answer.trim() ? d.answer.trim() : ETRANSFER_DEFAULTS.answer,
        });
        setFromServer(true);
      })
      .catch(() => {})
      .finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, []);

  return { pay, ready, fromServer };
}
