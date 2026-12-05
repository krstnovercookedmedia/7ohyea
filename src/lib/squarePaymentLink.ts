/**
 * A Square hosted payment link PER ORDER, instead of one shared link.
 *
 * 🔑 **This closes a gap the project has carried since the Stripe removal.**
 * The shared `square.link` page takes a CUSTOMER-ENTERED amount and carries no
 * reference of any kind, so a wrong figure is an underpayment somebody has to
 * chase, and two orders at the same total are indistinguishable in Square.
 * Reconciliation has been "cardholder name against order name" by hand.
 *
 * Both halves are fixed here: the amount is fixed by the link, and the order
 * number rides on the payment itself.
 *
 * 🔴 **It was impossible until 2026-12-01.** The notes said for months that a
 * per-order link was "blocked: there's no Square API access for this project".
 * That stopped being true when `SQUARE_ACCESS_TOKEN` was set for the card SDK
 * — and it stayed true after the SDK was switched off, because only
 * `NEXT_PUBLIC_SQUARE_ENVIRONMENT` was changed.
 *
 * ⚠️ **Server-only.** It reads the access token. Same rule as
 * `squarePayment.ts`, and pinned by the same kind of test.
 *
 * 🔴 **NOTHING IN THE REQUEST NAMES THIS STOREFRONT, AND THAT IS DELIBERATE.**
 * Two fields are left out for that reason and must stay out:
 *
 *   - **`checkout_options.redirect_url`** — optional, and the one field that
 *     would carry `7ohyea.ca` into Square's records on every order. Without
 *     it Square shows its own confirmation page, which is what the shared
 *     link already does today, so nothing is lost.
 *   - **Product names** — the line item reads `Order ORD-XXXXXX` and never
 *     what is in the box. The same property the SDK charge body had: Square
 *     sees an amount and a reference, never a catalogue.
 *
 * ⚠️ This is a decision about what we VOLUNTEER, not concealment: the
 * account, the volume and the token are Square's already. Do not read it as
 * licence to misrepresent the merchant — see the note on the mirror-site
 * proposal that was declined.
 */

import { fetchWithTimeout } from './fetchTimeout';
import {
  squareConfig, squareApiBase, SQUARE_API_VERSION, SQUARE_TIMEOUT_MS,
} from './squarePayment';

export type PaymentLinkResult =
  | { ok: true; url: string; linkId: string }
  | { ok: false; reason: string; detail: unknown };

/**
 * What the customer sees as the line item on Square's page.
 *
 * ⚠️ The order number and nothing else. It is also what appears on Square's
 * own receipt email, so it has to be something a customer recognises — and a
 * product name there would undo the whole point of the omission above.
 */
export function linkItemName(orderNumber: string): string {
  return `Order ${orderNumber}`;
}

/**
 * 🔴 **DERIVED FROM THE ORDER, and that is the OPPOSITE of the rule for a
 * charge.** `squarePayment.ts` refuses an order-derived idempotency key
 * because it would silently deduplicate a deliberate second CHARGE. Here the
 * dedup is the feature: one order must have exactly one link, for ever, so
 * that re-opening an email, reloading `/pay` or retrying after a dropped
 * connection all land on the same page rather than minting links Square then
 * stores by the dozen.
 */
export function linkIdempotencyKey(orderNumber: string): string {
  return `link-${orderNumber}`;
}

export async function createOrderPaymentLink(input: {
  orderNumber: string;
  amountCents: number;
  currency: string;
}): Promise<PaymentLinkResult> {
  const cfg = squareConfig();
  if (!cfg.configured) {
    return { ok: false, reason: 'not-configured', detail: { missing: cfg.missing } };
  }
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    return { ok: false, reason: 'bad-amount', detail: { amountCents: input.amountCents } };
  }
  if (!input.orderNumber) {
    return { ok: false, reason: 'no-order-number', detail: null };
  }

  const body = {
    idempotency_key: linkIdempotencyKey(input.orderNumber),
    quick_pay: {
      name: linkItemName(input.orderNumber),
      price_money: { amount: input.amountCents, currency: input.currency },
      location_id: cfg.locationId,
    },
    // 🔴 THE WHOLE POINT. Square's own type says this note is added "to the
    // resulting `Payment`", which is what makes a payment matchable back to
    // its order by `ListPayments` without guessing at names and amounts.
    // Confirmed against the published types, not recalled.
    payment_note: input.orderNumber,
  };

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${squareApiBase(cfg.environment)}/v2/online-checkout/payment-links`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.accessToken}`,
          'Content-Type': 'application/json',
          'Square-Version': SQUARE_API_VERSION,
        },
        body: JSON.stringify(body),
      },
      SQUARE_TIMEOUT_MS,
    );
  } catch (err) {
    // ⚠️ A VALUE, never a throw. The caller is a customer trying to pay; every
    // failure here has to fall through to the shared link rather than put an
    // error page between them and the checkout.
    return { ok: false, reason: 'network', detail: err instanceof Error ? err.message : String(err) };
  }

  let parsed: unknown = null;
  try { parsed = await res.json(); } catch { /* reported below as a bad body */ }

  if (!res.ok) {
    return { ok: false, reason: `http-${res.status}`, detail: parsed };
  }

  const url = (parsed as { payment_link?: { url?: string } })?.payment_link?.url;
  const id = (parsed as { payment_link?: { id?: string } })?.payment_link?.id;
  if (!url) {
    // A 200 carrying no link is the one outcome that would otherwise look like
    // success and redirect the customer to `undefined`.
    return { ok: false, reason: 'no-url', detail: parsed };
  }

  return { ok: true, url, linkId: String(id || '') };
}
