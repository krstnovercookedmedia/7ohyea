/**
 * Turning a Square payment into a paid order — in ONE place.
 *
 * 🔴 There are now two callers that learn about a hosted-link payment: the
 * polling cron, and `/pay` checking live at the moment a customer clicks. A
 * copy of this in each is the `trackingUrl()` failure this codebase has
 * already paid for several times, on the one path where drifting means an
 * order is marked paid without awarding points, firing GA4 or sending the
 * receipt — exactly the `/api/admin/shipping` direct-write bug, where a table
 * update ran no application code and the shipped email silently never went.
 *
 * ⚠️ **Server-only.** Reads the service key through its caller's client.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { reportError } from './report';
import { applyPaidOrder, type PaidOrderRow } from './orderPaid';
import type { SquarePaymentSummary } from './squarePaymentLookup';

export type SettleOutcome =
  /** This call made the transition: points, GA4 and the receipt have run. */
  | 'paid'
  /** Somebody else got there first. Not a failure. */
  | 'already'
  /** Money arrived, but not the amount owed. Nothing was marked paid. */
  | 'mismatch'
  /** The write failed; the customer has paid and the order still reads unpaid. */
  | 'failed';

/** Dollars to cents, the same rounding `squarePayment.ts` uses on the way out. */
function cents(total: unknown): number {
  const n = Number(total);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

export async function settleOrderFromSquare(
  sb: SupabaseClient,
  order: { id: string; order_number: string; total?: number | string | null },
  payment: SquarePaymentSummary,
): Promise<SettleOutcome> {
  // 🔴 **THE AMOUNT IS CHECKED, and it is checked HERE rather than at either
  // caller.** A per-order link fixes the price, so a mismatch should be
  // impossible — which is exactly why it must not pass silently if it happens:
  // the ways it can are a partial refund at Square's end, or the shared
  // customer-entered link somehow carrying this order's note. Marking the
  // order paid would then ship goods against money that never fully arrived,
  // and nothing downstream looks at the figure again.
  //
  // ⚠️ Compared in CENTS. The order total is a float in Postgres and Square's
  // amount is an integer; comparing dollars means `52.76 !== 52.760000000001`
  // refusing a perfectly good payment.
  const owed = cents(order.total);
  if (Number.isFinite(owed) && owed !== payment.amountCents) {
    // 🔴 ALERTS. Money has moved, the order will not ship, and no screen
    // anywhere explains the gap — this row is the only thing that can start a
    // human looking.
    void reportError('square.link.amount_mismatch', 'Square payment does not match the order total', {
      detail: {
        order: order.order_number,
        paymentId: payment.id,
        owedCents: owed,
        paidCents: payment.amountCents,
      },
    });
    return 'mismatch';
  }

  // 🔴 Conditional on still being pending, which is the ONLY thing stopping
  // the transition running twice when the cron and a `/pay` click land
  // together. A zero-row result means the other one won, and that is a
  // success, not an error.
  const { data: updated, error: updErr } = await sb
    .from('orders')
    .update({ payment_status: 'paid' })
    .eq('id', order.id)
    .eq('payment_status', 'pending')
    .select()
    .maybeSingle();

  if (updErr) {
    // 🔴 ALERTS. The customer's money has moved and the order reads unpaid, so
    // nothing will ship it and no screen explains why. Same reasoning as
    // `square.paid_unsaved` on the SDK path.
    void reportError('square.link.paid_unsaved', updErr.message, {
      detail: { order: order.order_number, paymentId: payment.id, amountCents: payment.amountCents },
    });
    return 'failed';
  }

  if (!updated) return 'already';

  // 🔴 ITS OWN STATEMENT. PostgREST fails a whole update over one unknown
  // column, so folding these in would mean that until
  // 2026_11_order_square_payment.sql is applied by hand, a real payment fails
  // to mark its own order paid. Separate, an unapplied migration costs only
  // the recorded payment id.
  {
    const { error: refErr } = await sb
      .from('orders')
      .update({ square_payment_id: payment.id, square_receipt_url: payment.receiptUrl })
      .eq('id', order.id);
    if (refErr) {
      void reportError('square.link.reference_unsaved', refErr.message, {
        detail: {
          order: order.order_number,
          paymentId: payment.id,
          hint: 'Apply supabase/migrations/2026_11_order_square_payment.sql — the payment id is not being recorded.',
        },
        alert: false,
      });
    }
  }

  // Points, GA4's purchase and the receipt — the same path the admin PATCH and
  // the SDK route use. Never a direct write that skips them.
  await applyPaidOrder(sb, order.id, updated as PaidOrderRow, { payment_status: 'pending' });
  return 'paid';
}
