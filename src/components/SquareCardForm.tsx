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
// 🔴 ONE definition of the contact shape, shared with the module that builds
// it. Declared separately here it would be free to drift from what the cart
// actually sends — and a field Square silently ignores because its name no
// longer matches is invisible until a chargeback.
import type { SquareBillingContact } from '@/lib/squareBilling';

/**
 * 🔴 **`unavailable` is NOT `failed`, and conflating them reached customers.**
 *
 * On the live storefront the form deliberately renders nothing while the
 * credentials are sandbox — so `ready` is false there permanently, and a
 * parent that only knows "not ready" tells every card customer that the card
 * form did not load. It did not fail; it was never meant to be there.
 * ORD-MWZBPEEY got that message on 7ohyea.ca.
 */
export type SquareFormStatus = 'unavailable' | 'loading' | 'ready' | 'failed';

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
  tokenize: (verify?: SquareVerifyInput) => Promise<{
    token: string | null;
    /**
     * Square's 3-D Secure verification token, passed to the Payments API as
     * `verification_token`. Its presence is what moves liability for a
     * fraudulent chargeback from the seller to the card issuer.
     *
     * 🔴 **`null` is NOT a failure and must not be treated as one.** Square
     * returns nothing when it decided the card needed no challenge, which is
     * the ordinary case for most Canadian domestic cards. Refusing to charge
     * without a token would decline most honest customers.
     */
    verificationToken: string | null;
    /**
     * Why verification did not produce a token, when something actually went
     * wrong. Separate from `error` because the charge still proceeds — this
     * is reported, never shown to the customer.
     */
    verifyError: string | null;
    error: string | null;
  }>;
};

/** What the parent must supply for verification to be attempted at all. */
export type SquareVerifyInput = {
  /** Decimal string. See SquareVerifyDetails — NOT cents. */
  amount: string;
  currencyCode: string;
  billingContact: SquareBillingContact;
};

/**
 * Ask Square to verify the buyer, and never let that stop the sale.
 *
 * 🔴 **VERIFICATION FAILING MUST NOT BLOCK THE CHARGE, and that is a
 * deliberate trade rather than laziness.** Canada does not mandate Strong
 * Customer Authentication the way Europe does, so the overwhelmingly common
 * outcome is that Square decides no challenge is needed and returns nothing.
 * Treating an absent token as a refusal would decline almost every honest
 * customer in order to guard against a rare fraudulent one.
 *
 * What is lost when it fails: the liability shift. The charge still goes
 * through, and a later fraudulent chargeback stays with the seller — exactly
 * where it sat before any of this existed. So the worst case here is today's
 * behaviour, which is what makes proceeding safe.
 *
 * ⚠️ **It is REPORTED, which is the half that matters.** A verification step
 * that silently stopped running would look identical to one that is working,
 * for as long as nobody has a chargeback — the single most expensive kind of
 * silence this file can produce. `verifyError` is what the cart reports.
 *
 * ⏭️ If Square's challenge flow is ever wanted as a hard gate — refuse the
 * charge unless a token comes back — that is a business decision about
 * declining real customers, not a code tidy-up. It is one `return` here.
 */
async function runVerify(
  payments: SquarePayments | null,
  cardToken: string,
  verify?: SquareVerifyInput,
): Promise<{ verificationToken: string | null; verifyError: string | null }> {
  // 🔴 Reported, not shrugged at. A parent that stops passing the details
  // switches the whole feature off with nothing anywhere failing — the
  // "prop accepted and ignored" trap, on the one path where the cost is a
  // chargeback nobody can trace back to this line.
  if (!verify) return { verificationToken: null, verifyError: 'verification-details-missing' };
  if (!payments) return { verificationToken: null, verifyError: 'payments-unavailable' };
  try {
    const res = await payments.verifyBuyer(cardToken, {
      amount: verify.amount,
      currencyCode: verify.currencyCode,
      intent: 'CHARGE',
      billingContact: verify.billingContact,
    });
    // ⚠️ `null` is a real, healthy answer — Square judged no challenge
    // necessary — so it is NOT an error and must not be reported as one, or
    // the log fills with the ordinary case and stops being read.
    return { verificationToken: res?.token ?? null, verifyError: null };
  } catch (err) {
    return {
      verificationToken: null,
      verifyError: err instanceof Error ? err.message : 'verifyBuyer threw',
    };
  }
}

type SquareCard = {
  attach: (el: HTMLElement | string) => Promise<void>;
  tokenize: () => Promise<{ status: string; token?: string; errors?: { message?: string }[] }>;
  destroy: () => Promise<void>;
};
/**
 * 🔴 `amount` is a DECIMAL STRING, not cents — `"143.53"`, never `14353`.
 *
 * Square's own type says so ("a string representation float with decimal
 * places"), and it is the opposite of the Payments API one field along, which
 * takes an integer number of cents. Passing cents here would ask the issuer
 * to verify a purchase a hundred times larger than the one being made, which
 * is exactly the kind of mismatch a challenge flow exists to refuse.
 */
type SquareVerifyDetails = {
  amount: string;
  currencyCode: string;
  intent: 'CHARGE';
  billingContact: SquareBillingContact;
};

/** `null` is a real answer: Square decided no verification was needed. */
type SquareVerifyResult = { token: string; userChallenged: boolean } | null;

type SquarePayments = {
  card: (opts?: unknown) => Promise<SquareCard>;
  verifyBuyer: (source: string, details: SquareVerifyDetails) => Promise<SquareVerifyResult>;
};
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
 * 🔴 **THE POSTAL FIELD IS NEVER PREFILLED. It was, for one afternoon, and it
 * BROKE CHECKOUT — read this before doing it again.**
 *
 * It cannot be hidden either: Square decides whether to show it from the
 * card's ISSUING COUNTRY, and for a Canadian card it is required for AVS.
 * `postalCode: false` belongs to the retired SqPaymentForm and causes declines
 * in exactly the countries this store sells to. So the field stays, and the
 * obvious kindness — filling it from the shipping address one field up — is
 * the trap.
 *
 * 🔑 **The field's FORMAT follows the card, not the address.** A US-issued
 * card turns it into a numeric **ZIP**, which will not take letters — so a
 * Canadian postal code pushed into it is rejected, `tokenize()` returns no
 * token, and the charge never leaves the browser. ORD-MWZBK2VJ was exactly
 * that: the customer reached the confirmation screen having been told only
 * that their card "could not be read".
 *
 * ⚠️ **It is NOT only a sandbox artifact.** Square's test cards are
 * US-issued, which is how it was found — but a real customer shipping to
 * Canada on a US card hits the identical wall, and for them it is an order
 * that cannot be paid for.
 *
 * 🔑 **Which way to be wrong:** no prefill costs six keystrokes; a wrong
 * prefill costs the whole sale, silently, for the subset of customers whose
 * card country differs from their address. Nothing on our side can know the
 * issuing country — Square detects it from the card number, after the fact —
 * so there is no version of this that is safe to re-add.
 */
export default function SquareCardForm({
  ref,
  onStatus,
}: {
  ref?: Ref<SquareCardHandle>;
  /**
   * Every state change, so the parent can tell "Square is switched off here"
   * from "the form broke". A boolean could not, and that difference reached
   * live customers — see SquareFormStatus.
   */
  onStatus?: (s: SquareFormStatus) => void;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<SquareCard | null>(null);
  /**
   * 🔴 Kept because `verifyBuyer` lives on `payments`, NOT on the card, and it
   * is called at submit time — long after the effect that created it has
   * returned. Without this the only way to reach it would be a second
   * `sdk.payments(...)` call, which is a different instance and is not what
   * tokenized the card.
   */
  const paymentsRef = useRef<SquarePayments | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [error, setError] = useState<string | null>(null);

  // 🔴 The host is read AFTER mount, never during render. `squareFormAllowed`
  // needs `window.location`, and branching on it while rendering is a
  // hydration mismatch — the `blogView.ts` trap. Until this is set the
  // component renders its own placeholder, not the form.
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    const ok = squareFormAllowed(squareClientConfig(), window.location.host);
    setAllowed(ok);
    // 🔴 Announced, not merely rendered as null. The parent otherwise sees
    // "not ready" and cannot tell that from a form that broke — which is how
    // every card customer on the live storefront was told the card form had
    // failed to load while Square was simply switched off there.
    if (!ok) onStatus?.('unavailable');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  useEffect(() => {
    if (allowed !== true) return;
    let live = true;
    const cfg = squareClientConfig();
    // 🔴 Announced on every mount. The parent keeps the LAST status it was
    // told, and `failed` is terminal — so switching payment method away and
    // back gave a fresh, working form while the cart still believed the old
    // one had broken, and refused to charge with "the card form did not
    // load". A remount has to reset that.
    onStatus?.('loading');

    (async () => {
      try {
        const sdk = await loadSdk(cfg.sandbox);
        if (!live) return;
        const payments = sdk.payments(cfg.applicationId, cfg.locationId);
        paymentsRef.current = payments;
        const card = await payments.card({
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
        onStatus?.('ready');
      } catch {
        if (!live) return;
        setStatus('failed');
        onStatus?.('failed');
      }
    })();

    return () => {
      live = false;
      const card = cardRef.current;
      cardRef.current = null;
      paymentsRef.current = null;
      // Destroyed on unmount, or switching payment method and back leaves the
      // old iframes attached and the new attach fails.
      if (card) void card.destroy().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);


  useImperativeHandle(ref, () => ({
    async tokenize(verify?: SquareVerifyInput) {
      setError(null);
      const card = cardRef.current;
      if (!card) {
        const msg = 'The card form is not ready yet. Please wait a moment and try again.';
        setError(msg);
        return { token: null, verificationToken: null, verifyError: null, error: msg };
      }
      try {
        const res = await card.tokenize();
        if (res.status === 'OK' && res.token) {
          const { verificationToken, verifyError } = await runVerify(
            paymentsRef.current, res.token, verify,
          );
          return { token: res.token, verificationToken, verifyError, error: null };
        }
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
        return { token: null, verificationToken: null, verifyError: null, error: msg };
      } catch {
        const msg = "We couldn't read that card. Please try again.";
        setError(msg);
        return { token: null, verificationToken: null, verifyError: null, error: msg };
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
