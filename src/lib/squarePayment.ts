/**
 * Charging a card through Square's Payments API.
 *
 * This is the SERVER half of the native checkout Kyle asked for on
 * 2026-11-20 — the Web Payments SDK renders Square-hosted card fields inside
 * our own cart, hands the browser a single-use token, and this file turns that
 * token into a payment. The card number never reaches this server, which is
 * what keeps the store out of card-data obligations.
 *
 * 🔴 **IT IS COMPLETELY INERT WITHOUT CREDENTIALS, AND THAT IS THE SAFETY
 * PROPERTY.** With the env vars unset `squareConfig().configured` is false,
 * every caller falls through to today's behaviour — the hosted
 * `square.link` page in `/pay` — and nothing about the storefront changes.
 * There is no half-configured state in which a customer meets a broken card
 * form: the same rule `quoteToken.ts` follows, where every rejection falls
 * through to the path that already worked.
 *
 * ⚠️ **Server-only.** It reads the access token and must never be imported by
 * a client component; the browser half needs only the APPLICATION id and the
 * LOCATION id, both of which are public by design and live in
 * `NEXT_PUBLIC_*`. Same split as `uploadKey.ts` vs `upload.ts`, with a far
 * worse failure — pinned by `squarePayment.test.ts`.
 *
 * ⏭️ **What this deliberately does NOT do: mark the order paid.** That
 * transition awards loyalty points, fires the GA4 `purchase` event and sends
 * the payment-received email, and it lives in a single block inside the
 * orders PATCH. Writing `payment_status` straight to the table from here is
 * exactly the bug `/api/admin/shipping` already produced once — a direct write
 * ran no application code and the shipped email never went out. The caller
 * routes the transition through that path; this file only moves money.
 */

import { fetchWithTimeout } from './fetchTimeout';

/** Square's API version header. Pinned: their responses change shape without it. */
export const SQUARE_API_VERSION = '2025-01-23';

/** One charge, bounded. Long enough for a card network, short enough for a request. */
export const SQUARE_TIMEOUT_MS = 15000;

export type SquareEnvironment = 'sandbox' | 'production';

export type SquareConfig = {
  applicationId: string;
  locationId: string;
  accessToken: string;
  environment: SquareEnvironment;
  /** Every value needed to take a payment is present. */
  configured: boolean;
  /** Which values are empty — for the admin check, never shown to a customer. */
  missing: string[];
};

/**
 * 🔴 **Every value is TRIMMED.** Vercel's environment-variable field keeps a
 * pasted trailing newline and does not show it — the trap that made a correct
 * `DEVELOPER_PASSWORD` answer "Incorrect password" and cost a day, and that
 * `CLICKSHIP_API_KEY` repeated with a **403 indistinguishable from a revoked
 * token**. An untrimmed access token here would answer 401 and read exactly
 * like credentials Square had rejected.
 *
 * ⚠️ Unlike `ADMIN_PASSWORD` this signs nothing, so trimming is free.
 */
export function squareConfig(): SquareConfig {
  const applicationId = (process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID || '').trim();
  const locationId = (process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID || '').trim();
  const accessToken = (process.env.SQUARE_ACCESS_TOKEN || '').trim();

  // 🔴 Default SANDBOX, never production. A deployment that forgets this
  // variable must not start taking real money against real cards; the failure
  // of erring the other way is silent and expensive, and only a sandbox
  // application id works against the sandbox host anyway.
  //
  // 🔴 ONE VARIABLE, shared with the browser half. It was briefly two —
  // SQUARE_ENVIRONMENT here and NEXT_PUBLIC_SQUARE_ENVIRONMENT there — which
  // means one value with two places to get it wrong, on the single highest
  // stakes configuration change this feature has: setting the server to
  // production and forgetting the client would leave the card form refusing
  // to render while this route happily took real money. A NEXT_PUBLIC
  // variable is readable on the server too, and the environment is not a
  // secret, so there is no reason for a second one. The trackingUrl() rule.
  const raw = (process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT || '').trim().toLowerCase();
  const environment: SquareEnvironment = raw === 'production' ? 'production' : 'sandbox';

  const missing = [
    ['NEXT_PUBLIC_SQUARE_APPLICATION_ID', applicationId],
    ['NEXT_PUBLIC_SQUARE_LOCATION_ID', locationId],
    ['SQUARE_ACCESS_TOKEN', accessToken],
  ].filter(([, v]) => !v).map(([k]) => k as string);

  return { applicationId, locationId, accessToken, environment, configured: missing.length === 0, missing };
}

/**
 * ⚠️ The sandbox host is NOT the production host with a prefix — it is its own
 * domain. `CLICKSHIP_API_BASE` records the same shape for Freightcom, where
 * the test host differs by more than the obvious part and is not inferable.
 */
export function squareApiBase(environment: SquareEnvironment): string {
  return environment === 'production'
    ? 'https://connect.squareup.com'
    : 'https://connect.squareupsandbox.com';
}

/**
 * 🔴 **CENTS, as an integer.** Square takes money in the currency's smallest
 * unit, and this codebase has already paid for getting that wrong in the other
 * direction: Freightcom quotes cents as a string and a naive `Number()` turned
 * an $18.85 rate into **$1,885 of shipping**. Every other field mismatch in
 * that integration produced an HTTP 400; that one would have produced a sale.
 *
 * ⚠️ `Math.round`, never `Math.floor` or a bare cast. `53.76 * 100` is
 * `5375.999999999999` in binary floating point, so a floor charges a cent
 * short on an order that looks exactly right — the same class as
 * `defaultParcel`'s weight and `usdFromCad`'s ceiling.
 */
export function toCents(amount: number | string): number {
  const n = Number(amount);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Not a chargeable amount: ${String(amount)}`);
  return Math.round(n * 100);
}

export type SquareChargeInput = {
  /** The single-use token the Web Payments SDK produced in the browser. */
  sourceId: string;
  /**
   * 🔴 The amount the SERVER computed, never a figure from the request body.
   * Same rule as the subtotal and the parcel's `unit`: a body-supplied amount
   * lets a crafted order pay a dollar for a $400 basket.
   */
  amountCents: number;
  currency: string;
  /** Our order number — Square's `reference_id`, so a payment is traceable. */
  orderNumber: string;
  /**
   * 🔴 Required, and it must be STABLE for one attempt. Square deduplicates on
   * it, which is what makes a retry after a dropped connection safe rather
   * than a second charge. `quoteToken.ts` records the mirror of this trap on
   * the admin resend button: a key derived from the order alone deduplicates a
   * DELIBERATE second attempt into silence.
   */
  idempotencyKey: string;
  /**
   * ⚠️ Deliberately NOT sent by default (Andrew, 2026-11-20): omitting the
   * buyer's email is the belt-and-braces way to guarantee Square emails them
   * nothing, since the store sends its own branded receipt. Square's own
   * forums say the Payments API emails nobody regardless, but this does not
   * depend on that being true.
   */
  buyerEmail?: string;
  /**
   * Square's 3-D Secure verification token, minted in the browser by
   * `payments.verifyBuyer()`.
   *
   * 🔴 **Its presence is what moves liability for a fraudulent chargeback
   * from the seller to the card issuer** — which is the entire reason it
   * exists, and why it is worth threading through four files for a field
   * that is sometimes absent.
   *
   * ⚠️ **Absent is NORMAL, not a fault.** Square returns nothing when it
   * judged the card needed no challenge, the ordinary case for Canadian
   * domestic cards. The charge proceeds either way; without it, liability
   * simply stays where it sat before this existed.
   */
  verificationToken?: string;
};

export type SquareChargeResult =
  | { ok: true; paymentId: string; status: string; receiptUrl: string | null }
  | { ok: false; reason: string; detail: unknown; retryable: boolean };

/**
 * A charge whose failure is always a VALUE, never a throw.
 *
 * The caller is a checkout request that has already taken a real order, so an
 * exception escaping here is a 500 on a customer who is mid-purchase. Every
 * path returns.
 */
export async function createSquarePayment(input: SquareChargeInput): Promise<SquareChargeResult> {
  const cfg = squareConfig();
  if (!cfg.configured) {
    return { ok: false, reason: 'not-configured', detail: { missing: cfg.missing }, retryable: false };
  }
  if (!input.sourceId) {
    return { ok: false, reason: 'no-source', detail: null, retryable: false };
  }
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    return { ok: false, reason: 'bad-amount', detail: { amountCents: input.amountCents }, retryable: false };
  }
  if (!input.idempotencyKey) {
    // Refused rather than generated here: a key minted inside this function is
    // fresh on every retry, which turns the one safeguard against a double
    // charge into decoration.
    return { ok: false, reason: 'no-idempotency-key', detail: null, retryable: false };
  }

  const body: Record<string, unknown> = {
    source_id: input.sourceId,
    idempotency_key: input.idempotencyKey,
    amount_money: { amount: input.amountCents, currency: input.currency },
    location_id: cfg.locationId,
    reference_id: input.orderNumber,
    // `autocomplete: true` captures immediately rather than authorising and
    // leaving the money to be taken later. The store ships on payment, so a
    // held authorisation would expire unclaimed.
    autocomplete: true,
  };
  if (input.buyerEmail) body.buyer_email_address = input.buyerEmail;
  // 🔴 `verification_token` — snake_case, matching the REST API. Square's own
  // server SDK spells the property `verificationToken` and serialises it to
  // this, so the camelCase form is what a reader half-remembers and it would
  // be IGNORED here: Square accepts the request, charges the card, and the
  // liability shift silently never happens. Confirmed against the published
  // serializer rather than recalled.
  if (input.verificationToken) body.verification_token = input.verificationToken;

  let res: Response;
  try {
    res = await fetchWithTimeout(`${squareApiBase(cfg.environment)}/v2/payments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
        'Square-Version': SQUARE_API_VERSION,
      },
      body: JSON.stringify(body),
    }, SQUARE_TIMEOUT_MS);
  } catch (err) {
    // Network or timeout. RETRYABLE, and only safe to retry because the
    // idempotency key is the caller's: Square may already have taken the money.
    return { ok: false, reason: 'unreachable', detail: String(err), retryable: true };
  }

  let parsed: unknown = null;
  try { parsed = await res.json(); } catch { /* a body we cannot read is still a status */ }

  if (!res.ok) {
    return {
      ok: false,
      reason: squareErrorReason(parsed, res.status),
      detail: parsed ?? { status: res.status },
      // 5xx may not have been processed; a 4xx will fail the same way for ever.
      retryable: res.status >= 500,
    };
  }

  const payment = (parsed as { payment?: Record<string, unknown> } | null)?.payment;
  const paymentId = typeof payment?.id === 'string' ? payment.id : '';
  const status = typeof payment?.status === 'string' ? payment.status : '';

  // 🔴 `COMPLETED` only. Square can answer 200 with `APPROVED` — authorised and
  // NOT captured — and treating that as money received marks an order paid for
  // funds that were never taken. An unexpected status is reported, never
  // assumed good.
  if (status !== 'COMPLETED') {
    return { ok: false, reason: `status-${status || 'unknown'}`, detail: parsed, retryable: false };
  }
  if (!paymentId) {
    return { ok: false, reason: 'no-payment-id', detail: parsed, retryable: false };
  }

  return {
    ok: true,
    paymentId,
    status,
    // Square's own receipt URL. Worth keeping even though the store sends its
    // own email: it is the only customer-facing proof that lives at Square.
    receiptUrl: typeof payment?.receipt_url === 'string' ? payment.receipt_url : null,
  };
}

/**
 * The first error code Square names, which is what distinguishes a declined
 * card from a bad token from a dead credential.
 *
 * ⚠️ Read off the RESPONSE rather than guessed. Three times in the ClickShip
 * integration the answer was already in the provider's reply and was being
 * thrown away — the label size, the card nicknames, the field-error map.
 */
export function squareErrorReason(parsed: unknown, status: number): string {
  const errors = (parsed as { errors?: Array<Record<string, unknown>> } | null)?.errors;
  const first = Array.isArray(errors) ? errors[0] : null;
  const code = typeof first?.code === 'string' ? first.code : '';
  return code || `http-${status}`;
}

/**
 * Whether a failure is the CUSTOMER'S to act on (a declined card, a wrong CVV)
 * rather than ours.
 *
 * 🔑 The distinction decides what the checkout screen says, and getting it
 * backwards is costly in both directions: telling someone their card was
 * declined when our credentials are dead sends them to their bank over
 * nothing, and telling them "something went wrong on our end" when the bank
 * refused means they never try another card.
 */
export const CUSTOMER_FIXABLE = new Set([
  'CARD_DECLINED',
  'CVV_FAILURE',
  'ADDRESS_VERIFICATION_FAILURE',
  'INVALID_EXPIRATION',
  'EXPIRATION_FAILURE',
  'CARD_EXPIRED',
  'INSUFFICIENT_FUNDS',
  'GENERIC_DECLINE',
  'TRANSACTION_LIMIT',
  'CARD_NOT_SUPPORTED',
  'INVALID_CARD',
  'INVALID_CARD_DATA',
  'VERIFY_CVV_FAILURE',
  'VERIFY_AVS_FAILURE',
]);

export function isCustomerFixable(reason: string): boolean {
  return CUSTOMER_FIXABLE.has(reason);
}
