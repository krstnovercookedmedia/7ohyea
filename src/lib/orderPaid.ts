/**
 * Everything that must happen when an order becomes PAID.
 *
 * 🔴 **THIS IS THE ONE IMPLEMENTATION, and that is the whole reason it is a
 * module.** Three things ride on this transition — the loyalty ledger, the
 * GA4 `purchase` event, and the payment-received email — and all three lived
 * inline in the orders PATCH, which is admin-guarded. A card charged at
 * checkout has to do the same three things, and the obvious shortcut is for
 * the payment route to write `payment_status` straight to the table.
 *
 * **That shortcut is a bug this codebase has already shipped once.**
 * `/api/admin/shipping` wrote `fulfillment_status: 'fulfilled'` directly to
 * Supabase, a direct table write runs no application code, and the shipped
 * email simply never went out — on the path a real parcel takes, while the
 * hand-fulfil path worked perfectly and hid it. Repeating that here would mean
 * a paid card order that awards no points, is invisible to GA4, and sends the
 * customer no receipt, with nothing failing anywhere.
 *
 * ⚠️ **It assumes the row is ALREADY updated.** The caller writes
 * `payment_status` and passes the updated row in; this never writes it itself.
 * Two writers of the same column is how a retry marks an order paid twice.
 *
 * ⚠️ **Every step is best-effort and independent.** Money has already changed
 * hands by the time this runs, so nothing here may throw: a failed loyalty
 * award must not cost the customer their receipt, and a refused email must not
 * lose the points. Each reports under its own scope.
 *
 * ⏭️ Deliberately NOT here: stock release, label refunds and the shipped
 * email. None of them belongs to becoming paid — they belong to cancelling and
 * to shipping, and they stay in the PATCH where those transitions are decided.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { awardOrderPoints, getLoyaltyConfig, getPointsBalance } from './loyalty';
import { gaEventFor, sendGaPurchase, type PaidOrder } from './gaPurchase';
import { renderEmail } from './emailTemplates';
import { sendEmail } from './email';
import { reportError } from './report';
import { getProducts } from './productsServer';

export type PaidOrderRow = {
  email?: string | null;
  order_number?: string | null;
  total?: number | string | null;
  user_id?: string | null;
};

export type PaidTransitionPrev = {
  payment_status?: string | null;
  fulfillment_status?: string | null;
} | null;

export type PaidTransitionResult = {
  /** The loyalty block appended to the receipt, '' when there is none. */
  pointsEmailBlock: string;
  /** Whether GA4 was told. False when this was not a real transition. */
  gaSent: boolean;
  /** true sent · false refused · null not attempted (no address). */
  emailSent: boolean | null;
};

/**
 * Award the points for a paid order and build the summary block the receipt
 * carries.
 *
 * Idempotent through `awardOrderPoints`, so re-saving an already-paid order
 * cannot double-award.
 */
async function awardAndDescribe(
  supabase: SupabaseClient,
  orderId: string,
  order: PaidOrderRow,
): Promise<string> {
  try {
    await awardOrderPoints(supabase, order as never);
    const uid = order.user_id;
    if (!uid) return '';
    const cfg = await getLoyaltyConfig(supabase);
    if (!cfg.enabled) return '';
    const { data: earnRow } = await supabase
      .from('loyalty_points').select('points').eq('order_id', orderId).eq('type', 'earn').maybeSingle();
    const earned = Number(earnRow?.points) || 0;
    const balance = await getPointsBalance(supabase, uid);
    if (earned <= 0 && balance <= 0) return '';
    return `<div style="background:#f4f2f3;border-radius:8px;padding:14px 18px;margin:0 0 20px">
                <p style="margin:0;font-size:14px;color:#df413f;font-weight:700">${earned > 0 ? `You earned ${earned} loyalty point${earned === 1 ? '' : 's'}` : 'Loyalty points'}</p>
                <p style="margin:4px 0 0;font-size:13px;color:#374151">Balance: <strong>${balance} point${balance === 1 ? '' : 's'}</strong>, worth <strong>$${(balance * cfg.redeemRate).toFixed(2)}</strong> off a future order.</p>
              </div>`;
  } catch (e) {
    await reportError('loyalty.award', e, { detail: { orderId } });
    return '';
  }
}

export async function applyPaidOrder(
  supabase: SupabaseClient,
  orderId: string,
  order: PaidOrderRow,
  prev: PaidTransitionPrev,
): Promise<PaidTransitionResult> {
  const pointsEmailBlock = await awardAndDescribe(supabase, orderId, order);

  // 🔴 Gated on a real TRANSITION, via the same `gaEventFor` the PATCH uses
  // for refunds. Re-saving an order that is already paid must not count the
  // revenue a second time, and that gate is the only thing preventing it —
  // `sendGaPurchase` itself is perfectly happy to send twice.
  let gaSent = false;
  if (gaEventFor(prev ?? {}, { payment_status: 'paid' }) === 'purchase') {
    try {
      await sendGaPurchase(order as unknown as PaidOrder, await getProducts());
      gaSent = true;
    } catch { /* analytics never fails a payment */ }
  }

  // The receipt. `null` when there is no address to send to — a guest order
  // placed without one is not a failure and must not be reported as one.
  let emailSent: boolean | null = null;
  if (order.email) {
    try {
      const paid = await renderEmail('payment_received', {
        orderNumber: order.order_number || '',
        total: Number(order.total || 0).toFixed(2),
      });
      // Slip the points summary in just before the email's closing tag.
      const html = pointsEmailBlock && paid.html.includes('</body>')
        ? paid.html.replace('</body>', `${pointsEmailBlock}</body>`)
        : paid.html + pointsEmailBlock;
      emailSent = await sendEmail(order.email, paid.subject, html, undefined, {
        kind: 'payment_received', orderNumber: order.order_number || undefined,
      });
    } catch (e) {
      emailSent = false;
      await reportError('order.payment_received_unsent', e, {
        detail: { order: order.order_number ?? null },
      });
    }
    // 🔴 The RESULT is checked. `sendEmail` returns false rather than throwing,
    // and the call site this was lifted from ignored it — so a refused receipt
    // for money already taken left no row naming the flow. The same omission
    // on the shipped email is why "people are not getting tracking emails"
    // went a week without evidence.
    if (emailSent === false) {
      await reportError('order.payment_received_unsent',
        'the order was marked paid but the customer was not emailed', {
        detail: { order: order.order_number ?? null },
      });
    }
  }

  return { pointsEmailBlock, gaSent, emailSent };
}
