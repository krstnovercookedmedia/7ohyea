// When the customer is told their tracking number.
//
// 🔴 **The shipped email used to fire ONLY on the transition to `fulfilled`,
// and that silently lost the tracking number on the most ordinary workflow
// there is.** Kyle, 2026-09-22: *"people still not getting tracking emails"*.
//
// The sequence that loses it, which is supported and documented behaviour at
// every step:
//   1. the order is marked shipped with the tracking box empty — a real
//      workflow (`fulfilGuard.test.ts` exists because a local drop-off has no
//      number at all, and one is often simply not to hand yet);
//   2. the customer gets the shipped email, which says in as many words
//      *"Your tracking number will follow shortly"*;
//   3. the number is added later — and `fulfillment_status` is ALREADY
//      `fulfilled`, so the transition test is false and **nothing is sent, ever**.
//
// 🔑 So the store made a promise in writing and then had no code path that
// could keep it. Nothing failed, nothing was logged, and from the customer's
// side it is indistinguishable from the email having gone to spam — which is
// why this survived a week of looking at deliverability.
//
// The rule is therefore about the CUSTOMER'S KNOWLEDGE, not about a status
// change: send when the order is fulfilled and carries a tracking number they
// have not been told. That covers the first fulfilment exactly as before, and
// additionally covers the number arriving afterwards.
//
// ⚠️ **Import-free**, so the orders route can read it without dragging anything
// in. Same rule as `shippingRates.ts` / `fx.ts` / `fulfilmentCopy.ts`.

export interface ShippedState {
  fulfillment_status?: string | null;
  tracking_number?: string | null;
}

/** Trimmed and case-folded: a cosmetic edit is not news worth an email. */
function tn(v: string | null | undefined): string {
  return String(v ?? '').trim().toUpperCase();
}

/**
 * Should the "your order has been processed" email go out for this write?
 *
 * @param prev the order as it was BEFORE the update
 * @param next the order as it is AFTER it
 *
 * 🔴 Two sends, never three. The cases:
 *  - not fulfilled → fulfilled ....... yes, first time (unchanged)
 *  - fulfilled, no number → number ... yes, this is the promise being kept
 *  - fulfilled, number corrected ..... yes, they are holding the wrong one
 *  - fulfilled, same number restated . NO — the re-send this gate exists to stop
 *  - fulfilled, number cleared ....... NO — there is nothing to tell them
 *  - anything → not fulfilled ........ NO
 */
export function shouldSendShipped(prev: ShippedState | null | undefined, next: ShippedState): boolean {
  if (String(next?.fulfillment_status || '') !== 'fulfilled') return false;

  const wasFulfilled = String(prev?.fulfillment_status || '') === 'fulfilled';
  // First fulfilment. Sent whether or not a number is attached, because the
  // email's own no-tracking wording is written for exactly this case.
  if (!wasFulfilled) return true;

  // Already fulfilled, so the customer has had one email. The only thing that
  // makes a second one honest is a tracking number they were not given.
  const before = tn(prev?.tracking_number);
  const after = tn(next?.tracking_number);
  if (!after) return false;
  return before !== after;
}
