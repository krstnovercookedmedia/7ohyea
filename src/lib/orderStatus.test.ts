import { describe, it, expect } from 'vitest';
import { statusEffects } from './orderStatus';

// Stock and loyalty both move off these decisions, and both fail silently when
// wrong — released twice invents inventory, never released makes a product look
// sold out forever. Every transition the admin panel can produce is covered.

const pending = { payment_status: 'pending', fulfillment_status: 'unfulfilled' };
const paid = { payment_status: 'paid', fulfillment_status: 'unfulfilled' };
const shipped = { payment_status: 'paid', fulfillment_status: 'fulfilled' };
const cancelled = { payment_status: 'pending', fulfillment_status: 'cancelled' };

describe('statusEffects', () => {
  it('cancels via fulfillment_status, which is what the admin panel sets', () => {
    // The original bug: the release was keyed on payment_status === 'cancelled',
    // so cancelling an order released no stock and reversed no points at all.
    const e = statusEffects(paid, { fulfillment_status: 'cancelled' });
    expect(e.releaseStock).toBe(true);
    expect(e.reversePoints).toBe(true);
    expect(e.refundLabel).toBe(true);
  });

  it('still honours payment_status cancelled, which the DB permits', () => {
    expect(statusEffects(paid, { payment_status: 'cancelled' }).releaseStock).toBe(true);
  });

  it('releases stock on a refund', () => {
    expect(statusEffects(shipped, { payment_status: 'refunded' }).releaseStock).toBe(true);
  });

  it('does not release twice when an already-cancelled order is patched again', () => {
    // release_stock() has no idempotency guard, so a second release would hand
    // back the same units and invent inventory out of nothing.
    const e = statusEffects(cancelled, { fulfillment_status: 'cancelled' });
    expect(e.releaseStock).toBe(false);
    expect(e.refundLabel).toBe(false);
  });

  it('does not release again when refunding an already-cancelled order', () => {
    const e = statusEffects(cancelled, { payment_status: 'refunded' });
    expect(e.releaseStock).toBe(false);
  });

  it('reverses points but keeps the reservation when a mistaken "paid" is undone', () => {
    // The order is pending again, and a pending order legitimately holds its
    // stock until it is paid or cancelled. Releasing here would let the units be
    // sold twice while this order is still open.
    const e = statusEffects(paid, { payment_status: 'pending' });
    expect(e.reversePoints).toBe(true);
    expect(e.releaseStock).toBe(false);
  });

  it('reverses points when a paid order is marked failed', () => {
    expect(statusEffects(paid, { payment_status: 'failed' }).reversePoints).toBe(true);
  });

  it('does nothing when marking an order paid', () => {
    // Awarding points on payment is handled separately; this must not claw back.
    const e = statusEffects(pending, { payment_status: 'paid' });
    expect(e).toEqual({ releaseStock: false, reversePoints: false, refundLabel: false });
  });

  it('does nothing when re-saving an already-paid order', () => {
    const e = statusEffects(paid, { payment_status: 'paid' });
    expect(e).toEqual({ releaseStock: false, reversePoints: false, refundLabel: false });
  });

  it('does nothing when shipping a paid order', () => {
    const e = statusEffects(paid, { fulfillment_status: 'fulfilled' });
    expect(e).toEqual({ releaseStock: false, reversePoints: false, refundLabel: false });
  });

  it('treats an omitted field as unchanged, not cleared', () => {
    // A PATCH that only sets tracking info must not look like a cancel because
    // fulfillment_status came through undefined.
    const e = statusEffects(cancelled, {});
    expect(e.releaseStock).toBe(false);
    expect(e.reversePoints).toBe(false);
  });

  it('does not reverse points twice when a cancelled order is cancelled again', () => {
    const e = statusEffects(cancelled, { fulfillment_status: 'cancelled' });
    expect(e.reversePoints).toBe(false);
  });

  it('re-cancels correctly after a re-pay, since re-paying un-reverses', () => {
    // paid -> cancelled -> paid -> cancelled must release each time it re-enters
    // cancelled, because paying again re-reserves and un-reverses.
    const rePaid = { payment_status: 'paid', fulfillment_status: 'unfulfilled' };
    expect(statusEffects(rePaid, { fulfillment_status: 'cancelled' }).releaseStock).toBe(true);
  });

  it('handles a missing previous row without throwing', () => {
    const e = statusEffects({}, { fulfillment_status: 'cancelled' });
    expect(e.releaseStock).toBe(true);
  });
});
