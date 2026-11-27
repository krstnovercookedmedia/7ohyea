'use client';

/**
 * Square's card fields, rendered inside our own checkout.
 *
 * The customer types their card number here and it never reaches our server:
 * these inputs are Square-hosted iframes, and `tokenize()` returns a
 * single-use token which `/api/square/pay` turns into money. That is what
 * keeps the store out of card-data obligations, and it is why the fields
 * cannot be our own `<input>` elements however much we style them.
 *
 * 🔴 **Renders NOTHING unless `squareFormAllowed()` says so.** Sandbox
 * credentials take no money and Square still answers COMPLETED, so a sandbox
 * form on the live storefront would mark orders paid for nothing. The route
 * carries the same guard server-side — this one only avoids showing a form
 * that would be refused.
 *
 * ⚠️ The parent drives submission: it places the order first, then calls
 * `tokenize()`. Order-first is deliberate — a charge with no order behind it
 * is money taken that nothing can ship, while an order with no charge is just
 * an unpaid order the customer can still pay by link.
 */

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { squareClientConfig, squareSdkUrl, squareFormAllowed } from '@/lib/squareClient';
import { isCanadianPostal, normalizePostal } from '@/lib/postal';

export type SquareCardHandle = {
  /**
   * The single-use token, with the reason beside it when there isn't one.
   *
   * 🔴 **The reason is RETURNED, not just displayed.** Square names the field
   * it rejected — "Enter a valid expiration date" — and this component shows
   * that on the checkout screen. But a failed tokenize means the order has
   * already been placed, so that screen is replaced a moment later by the
   * confirmation one and the message goes with it. ORD-MWZBK2VJ is exactly
   * that: the customer was told only "your card details could not be read",
   * which names nothing they can act on, and neither the server nor
   * `error_log` had any idea which field it was.
   */
  tokenize: () => Promise<{ token: string | null; error: string | null }>;
};

type SquareCard = {
  attach: (el: HTMLElement | string) => Promise<void>;
  tokenize: () => Promise<{ status: string; token?: string; errors?: { message?: string }[] }>;
  destroy: () => Promise<void>;
  /** Optional: absent on older SDK builds, hence every call is guarded. */
  configure?: (opts: { postalCode?: string }) => Promise<void>;
};
type SquarePayments = { card: (opts?: unknown) => Promise<SquareCard> };
type SquareSdk = { payments: (appId: string, locationId: string) => SquarePayments };

declare global {
  interface Window { Square?: SquareSdk }
}

/**
 * 🔴 ONE script load for the life of the page, as a module-level promise.
 * The component can mount, unmount and remount as the customer switches
 * payment method, and appending the tag again gives two copies of the SDK and
 * an `attach` that fails with nothing naming the cause.
 */
let sdkPromise: Promise<SquareSdk> | null = null;

function loadSdk(sandbox: boolean): Promise<SquareSdk> {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<SquareSdk>((resolve, reject) => {
    if (typeof window === 'undefined') { reject(new Error('no window')); return; }
    if (window.Square) { resolve(window.Square); return; }
    const el = document.createElement('script');
    el.src = squareSdkUrl(sandbox);
    el.async = true;
    el.onload = () => window.Square ? resolve(window.Square) : reject(new Error('Square SDK loaded but absent'));
    // ⚠️ Cleared on failure, so a customer who loses connection mid-load and
    // retries is not stuck with a permanently rejected promise.
    el.onerror = () => { sdkPromise = null; reject(new Error('Square SDK failed to load')); };
    document.head.appendChild(el);
  });
  return sdkPromise;
}

/**
 * 🔴 **The postal code field CANNOT be hidden, so it is PREFILLED instead.**
 *
 * Square decides whether to show it from the card's issuing country, and for a
 * Canadian card it is required — it is what the bank matches for AVS. There is
 * no supported option that removes it, and the one that looks like it
 * (`postalCode: false`) belongs to the retired SqPaymentForm and causes
 * declines in exactly the countries this store sells to. So the field stays;
 * what we can do is stop the customer typing a value they entered one field
 * higher up.
 *
 * ⚠️ **Only a COMPLETE code is ever sent.** Pushing "V9T" in mid-keystroke
 * puts Square's own field into its error state — a red box on the CARD while
 * the customer is still typing their ADDRESS, which reads as their card being
 * refused. `isCanadianPostal` is the same completeness test the quoting effect
 * uses, so the two cannot disagree about when an address is finished.
 *
 * ⚠️ Sent **normalised** (`V9T5V3`). A UK merchant reported a postcode mangled
 * by the field's own validation when passed with its separator, and the
 * compact form is what carrier APIs already receive from `normalizePostal`.
 */
export default function SquareCardForm({
  ref,
  onReady,
  postalCode,
}: {
  ref?: Ref<SquareCardHandle>;
  /** Told once the fields are usable, so the parent can enable its button. */
  onReady?: (ready: boolean) => void;
  /** The shipping postal code as typed. Incomplete values are ignored. */
  postalCode?: string;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<SquareCard | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [error, setError] = useState<string | null>(null);

  // 🔴 The host is read AFTER mount, never during render. `squareFormAllowed`
  // needs `window.location`, and branching on it while rendering is a
  // hydration mismatch — the `blogView.ts` trap. Until this is set the
  // component renders its own placeholder, not the form.
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    setAllowed(squareFormAllowed(squareClientConfig(), window.location.host));
  }, []);

  // '' until the address is actually finished — see the note on the component.
  const completePostal = isCanadianPostal(postalCode) ? normalizePostal(String(postalCode)) : '';

  // 🔴 A REF, not a dependency. The fields take about a second to mount, and
  // re-attaching them on a keystroke would tear out whatever the customer had
  // already typed into the card number. So the attach effect reads the postal
  // code without depending on it; the effect below keeps the mounted field in
  // step. Kept current in an effect that is DECLARED FIRST, so it has already
  // run by the time the attach effect reads it on mount.
  const postalRef = useRef('');
  useEffect(() => { postalRef.current = completePostal; }, [completePostal]);

  useEffect(() => {
    if (allowed !== true) return;
    let live = true;
    const cfg = squareClientConfig();

    (async () => {
      try {
        const sdk = await loadSdk(cfg.sandbox);
        if (!live) return;
        const payments = sdk.payments(cfg.applicationId, cfg.locationId);
        const card = await payments.card({
          // Supplied at creation as well as by the effect below, so a customer
          // who filled the address before choosing Card never sees the field
          // blank and then fill itself.
          ...(postalRef.current ? { postalCode: postalRef.current } : {}),
          style: {
            // 16px or larger, or iOS zooms the whole page on focus — on a
            // checkout where ~99% of traffic is a phone.
            input: { fontSize: '16px', color: '#111111' },
            'input::placeholder': { color: '#9ca3af' },
            '.input-container': { borderColor: '#d8d2cd', borderRadius: '10px' },
            '.input-container.is-focus': { borderColor: '#df413f' },
            '.input-container.is-error': { borderColor: '#bf2220' },
            '.message-text.is-error': { color: '#bf2220' },
          },
        });
        if (!live) { await card.destroy().catch(() => {}); return; }
        // ⚠️ Attach to the ELEMENT, not a selector. Two card forms on one page
        // (a remount mid-transition) would both match an id and the second
        // attach throws.
        if (!boxRef.current) { await card.destroy().catch(() => {}); return; }
        await card.attach(boxRef.current);
        if (!live) { await card.destroy().catch(() => {}); return; }
        cardRef.current = card;
        setStatus('ready');
        onReady?.(true);
      } catch {
        if (!live) return;
        setStatus('failed');
        onReady?.(false);
      }
    })();

    return () => {
      live = false;
      const card = cardRef.current;
      cardRef.current = null;
      // Destroyed on unmount, or switching payment method and back leaves the
      // old iframes attached and the new attach fails.
      if (card) void card.destroy().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  // Keeps the mounted field in step when the customer edits their address
  // after the card fields have loaded — the ordinary order on a phone, where
  // the payment method is chosen before the form is finished.
  //
  // ⚠️ Every failure is swallowed. `configure` is absent on older SDK builds
  // and rejects on a value it dislikes, and neither may break a card form that
  // is otherwise working: the worst case is the customer types six characters.
  useEffect(() => {
    if (status !== 'ready' || !completePostal) return;
    const card = cardRef.current;
    if (!card?.configure) return;
    void card.configure({ postalCode: completePostal }).catch(() => {});
  }, [status, completePostal]);

  useImperativeHandle(ref, () => ({
    async tokenize() {
      setError(null);
      const card = cardRef.current;
      if (!card) {
        const msg = 'The card form is not ready yet. Please wait a moment and try again.';
        setError(msg);
        return { token: null, error: msg };
      }
      try {
        const res = await card.tokenize();
        if (res.status === 'OK' && res.token) return { token: res.token, error: null };
        // 🔴 Square's own field errors, shown as they are — they name the
        // field ("Enter a valid expiration date"), which a generic "check
        // your card details" cannot, on the one screen where a customer has
        // to work out what is wrong before they will try again.
        //
        // ⚠️ `status` is carried when there is no message, because a refusal
        // with an empty `errors` array is otherwise indistinguishable here
        // from one we simply failed to read.
        const first = res.errors?.find(e => e.message)?.message;
        const msg = first || `Please check your card details and try again. (${res.status || 'no status'})`;
        setError(msg);
        return { token: null, error: msg };
      } catch {
        const msg = "We couldn't read that card. Please try again.";
        setError(msg);
        return { token: null, error: msg };
      }
    },
  }), []);

  if (allowed === null) return <div style={{ minHeight: 120 }} aria-hidden />;
  if (allowed === false) return null;

  return (
    <div style={{ marginTop: 14 }}>
      <div
        ref={boxRef}
        style={{ minHeight: 90 }}
        // The fields are Square's iframes; this is only their container.
        aria-label="Card details"
      />
      {status === 'loading' && (
        <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--ink-3)' }}>Loading secure card fields…</p>
      )}
      {status === 'failed' && (
        <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--forest-text)' }}>
          The card form couldn&rsquo;t load. Please refresh, or choose e-Transfer.
        </p>
      )}
      {error && (
        <p role="alert" style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--forest-text)', fontWeight: 600 }}>
          {error}
        </p>
      )}
    </div>
  );
}
