// What a status change to an order actually implies.
//
// Extracted from the orders PATCH route because getting it wrong is expensive and
// silent: release_stock() has no idempotency guard of its own, so a release fired
// twice invents inventory that doesn't exist, and a release that never fires makes
// a product look permanently sold out. Neither shows up as an error.
//
// Pure, so every transition is testable without a database — see orderStatus.test.ts.

export interface OrderStatusState {
  payment_status?: string | null;
  fulfillment_status?: string | null;
}

/** Only the fields a PATCH may change that affect stock/points. */
export interface OrderStatusPatch {
  payment_status?: string | null;
  fulfillment_status?: string | null;
}

export interface StatusEffects {
  /** Put reserved units back on the shelf. Never true twice for the same order. */
  releaseStock: boolean;
  /** Take earned/redeemed points off the ledger. */
  reversePoints: boolean;
  /** Ask the carrier to refund an unused label. */
  refundLabel: boolean;
}

/** States in which an order no longer holds its stock reservation. */
function isReleased(s: OrderStatusState): boolean {
  return s.payment_status === 'refunded' || s.payment_status === 'cancelled'
    || s.fulfillment_status === 'cancelled';
}

/**
 * Work out what a status change implies.
 *
 * Three rules, each of which was wrong at some point:
 *
 * 1. **Cancel is a fulfillment_status change.** The original code released stock
 *    on `payment_status === 'cancelled'`, but the admin panel cancels by setting
 *    fulfillment_status — so cancelling released nothing and reversed nothing.
 *    Both columns are honoured now, since the DB permits either.
 *
 * 2. **Only on a transition.** Re-sending the same status must do nothing.
 *
 * 3. **Stock and points don't move together.** Reverting an order marked paid by
 *    mistake claws points back (the sale didn't happen) but must NOT release
 *    stock: it's pending again, and a pending order legitimately holds its
 *    reservation until it's paid or cancelled.
 */
export function statusEffects(prev: OrderStatusState, patch: OrderStatusPatch): StatusEffects {
  // An omitted field means "unchanged", not "cleared".
  const nextPayment = patch.payment_status ?? prev.payment_status ?? null;
  const nextFulfillment = patch.fulfillment_status ?? prev.fulfillment_status ?? null;
  const next: OrderStatusState = { payment_status: nextPayment, fulfillment_status: nextFulfillment };

  const releaseStock = isReleased(next) && !isReleased(prev);

  const wasPaid = prev.payment_status === 'paid';
  const nowPaid = nextPayment === 'paid';
  const cancellingNow = nextFulfillment === 'cancelled' && prev.fulfillment_status !== 'cancelled';
  const reversePoints = (wasPaid && !nowPaid) || cancellingNow;

  return { releaseStock, reversePoints, refundLabel: releaseStock };
}
