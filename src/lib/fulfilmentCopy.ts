/**
 * What the CUSTOMER is told once a label has been bought.
 *
 * 🔴 **"Shipped" was a claim the store could not make.** Owner via Kyle,
 * 2026-09-17: *"need to change it so that orders do not show as shipped on
 * peoples accounts on the site when labels have been printed. Needs to say
 * 'order processed and shipping soon, please keep an eye on your tracking'"*.
 *
 * `fulfillment_status = 'fulfilled'` means **a label was purchased**, nothing
 * more. The parcel is still on a desk in Nanaimo until it is handed over, which
 * can be the next business day — or Tuesday, over a long weekend. So a customer
 * read "Shipped", watched a tracking number report nothing for two days, and
 * concluded the parcel was lost. The store then spends the support time.
 *
 * ⚠️ **This is the one thing the order row actually knows.** There IS a real
 * delivery status (`orders.delivery_status`, filled by
 * `/api/cron/track-shipments`), but no customer-facing page reads it yet — so
 * `fulfilled` cannot be narrowed to "in transit" here without inventing it. The
 * honest word for "we bought the postage" is *processed*.
 *
 * 🔑 **One module because this wording is on FOUR surfaces** — the account
 * order list, the order detail pill, its shipment block and its no-tracking
 * line — and the shipped email says the same thing in its own file. Five copies
 * of one sentence is the shape that produced the `trackingUrl()` bug and the
 * five-way `qty`/`pack` receipt bug in this same codebase. When this changes,
 * it changes once.
 *
 * ⚠️ **Import-free**, because both pages that read it are client components.
 * Same rule as `shippingRates.ts` / `packStock.ts` / `postal.ts`.
 */

/** The pill beside an order once its label exists. Never "Shipped". */
export const FULFILLED_LABEL = 'Processed';

/** The pill before that. */
export const UNFULFILLED_LABEL = 'Processing';

/**
 * The sentence under a processed order.
 *
 * Ends on the instruction rather than the status, because the action that
 * actually saves a support email is the customer watching their own tracking
 * instead of writing in on day two.
 */
export const FULFILLED_NOTE =
  'Your order has been processed and will ship soon. Please keep an eye on your tracking for updates.';

/**
 * The same, for an order processed with no tracking number on it.
 *
 * ⚠️ Deliberately does NOT promise that tracking will appear. It said "Tracking
 * info will appear here once available", and a local drop-off has no tracking
 * number and never will — `fulfilGuard.test.ts` exists because hand-fulfilling
 * with an empty tracking box is a real, supported workflow. Promising a number
 * that is never coming is worse than saying nothing about it.
 */
export const FULFILLED_NOTE_NO_TRACKING =
  'Your order has been processed and will ship soon. Some orders are dropped off locally and have no tracking number; if yours has one, it will show here.';

/** "Processed · Canada Post" — what the label was bought through. */
export function fulfilledVia(carrier?: string | null): string {
  const name = String(carrier || '').trim();
  return name ? `${FULFILLED_LABEL} · label created with ${name}` : FULFILLED_LABEL;
}
