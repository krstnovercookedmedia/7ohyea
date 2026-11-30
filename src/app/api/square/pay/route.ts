/**
 * Take a card payment for an order the customer has already placed.
 *
 * The browser's Square card fields produce a single-use token; this turns it
 * into money and marks the order paid. The card number never reaches here.
 *
 * 🔴 **THE AMOUNT IS READ FROM THE ORDER ROW, NEVER FROM THE BODY.**
 * `squarePaySchema` has no amount field at all, and this route looks the order
 * up by its number and charges `orders.total`. A body-supplied figure would
 * let a crafted request pay a dollar for a $400 basket — the same rule the
 * subtotal, the parcel's `unit` and the client IP already follow.
 *
 * 🔴 **Marking paid goes through `applyPaidOrder`**, which is also what the
 * admin PATCH calls. Writing `payment_status` here and stopping would award no
 * loyalty points, tell GA4 nothing and send no receipt — the
 * `/api/admin/shipping` direct-write bug, where the shipped email silently
 * never went out for weeks.
 *
 * ⚠️ **Inert without credentials.** With the env vars unset this answers 503
 * and takes no money; the cart keeps offering the hosted payment link exactly
 * as it does today.
 */

import { NextRequest, NextResponse } from 'next/server';
import { parseBody, squarePaySchema } from '@/lib/schemas';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { createServiceClient } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { applyPaidOrder, type PaidOrderRow } from '@/lib/orderPaid';
import {
  squareConfig, createSquarePayment, toCents, isCustomerFixable,
} from '@/lib/squarePayment';
import { LIVE_HOSTS } from '@/lib/squareClient';

// A card-network call sits inside this request. The platform default is 10s,
// and `SQUARE_TIMEOUT_MS` alone is 15 — overrun kills the function AFTER the
// money may have moved, which is the one outcome that must not happen.
// ⚠️ Build output: it needs a deploy to take effect.
export const maxDuration = 30;

/** What the customer is told. Never the provider's raw message. */
function customerMessage(reason: string): string {
  if (isCustomerFixable(reason)) {
    return 'Your card was declined. Please check the details or try a different card.';
  }
  return "We couldn't process that payment. Your order is saved — please try again, or pay by e-Transfer.";
}

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.squarePay);
  if (limited) return limited;

  const parsed = await parseBody(req, squarePaySchema);
  if (!parsed.ok) return parsed.response;
  const { orderNumber, sourceId, idempotencyKey, verificationToken } = parsed.data;

  const cfg = squareConfig();
  if (!cfg.configured) {
    // Not an error the customer caused, and not something they can retry into
    // working. The cart should never have shown them a card form.
    void reportError('square.not_configured', 'card payment attempted with no Square credentials', {
      detail: { missing: cfg.missing, order: orderNumber },
      alert: false,
    });
    return NextResponse.json(
      { error: 'Card payments are not available right now. Please pay by e-Transfer.' },
      { status: 503 },
    );
  }

  // 🔴 SANDBOX CREDENTIALS MUST NEVER CHARGE ON THE LIVE STOREFRONT, and this
  // is the half that actually matters. `squareClient.ts` stops the card FORM
  // rendering, but a form is a hint: `NEXT_PUBLIC_SQUARE_APPLICATION_ID` ships
  // in the browser bundle by design, so anyone could initialise Square's
  // sandbox SDK with that public id, mint a test token and POST it here.
  // Sandbox answers COMPLETED and takes no money — so without this check the
  // order is marked paid, points awarded and a receipt sent, for free, on a
  // crafted request. The guard has to be server-side, on this route.
  const host = (req.headers.get('host') || '').toLowerCase().split(':')[0];
  if (cfg.environment !== 'production' && LIVE_HOSTS.includes(host)) {
    void reportError('square.sandbox_on_live', 'sandbox credentials reached the live storefront', {
      detail: { host, order: orderNumber },
    });
    return NextResponse.json(
      { error: 'Card payments are not available right now. Please pay by e-Transfer.' },
      { status: 503 },
    );
  }

  const sb = createServiceClient();

  // 🔴 `.maybeSingle()`, so "no such order" and "the database is unreachable"
  // are different answers. `.single()` reports an empty result as an error and
  // would turn a blip into "that order does not exist" for somebody holding a
  // receipt. Same rule as /api/blog/[slug].
  const { data: order, error: readErr } = await sb
    .from('orders')
    .select('id, order_number, email, total, payment_status, user_id')
    .eq('order_number', orderNumber)
    .maybeSingle();

  if (readErr) {
    void reportError('square.order_read', readErr.message, { detail: { order: orderNumber } });
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
  if (!order) {
    return NextResponse.json({ error: 'That order could not be found.' }, { status: 404 });
  }

  const status = String((order as { payment_status?: string }).payment_status || '');

  // 🔴 ALREADY PAID IS A SUCCESS, NOT AN ERROR, and this is the real
  // double-charge guard. A customer who double-taps, or whose first response
  // was lost, must not be charged twice — and must not be told their payment
  // failed for money the store already has.
  if (status === 'paid') {
    return NextResponse.json({ ok: true, alreadyPaid: true });
  }

  // Refunded or cancelled. Charging would take money for an order nobody is
  // going to ship.
  if (status !== 'pending') {
    return NextResponse.json(
      { error: 'That order can no longer be paid for. Please contact us.' },
      { status: 409 },
    );
  }

  let amountCents: number;
  try {
    amountCents = toCents((order as { total?: number | string }).total ?? 0);
  } catch (e) {
    void reportError('square.bad_total', e, { detail: { order: orderNumber } });
    return NextResponse.json({ error: 'Something went wrong. Please contact us.' }, { status: 500 });
  }

  const charge = await createSquarePayment({
    sourceId,
    amountCents,
    currency: 'CAD',
    orderNumber,
    idempotencyKey,
    // 🔴 Taken from the body, and that is safe here in a way the AMOUNT is
    // not: a verification token is minted by Square, verified by Square, and
    // only ever ADDS protection. A forged or absent one buys nothing — the
    // charge proceeds exactly as it does today, with liability unshifted.
    // Compare the amount two lines up, which is read from the order row
    // precisely because the body cannot be trusted with it.
    verificationToken,
    // ⚠️ No buyer email, deliberately — Square emails the customer nothing and
    // the store sends its own branded receipt. See squarePayment.ts.
  });

  if (!charge.ok) {
    void reportError('square.charge_failed', charge.reason, {
      detail: { order: orderNumber, reason: charge.reason, retryable: charge.retryable, detail: charge.detail },
      // A declined card is the customer's business and happens all day; a dead
      // credential or an unreachable processor is ours and nobody else will
      // find it.
      alert: !isCustomerFixable(charge.reason),
    });
    return NextResponse.json(
      { error: customerMessage(charge.reason), declined: isCustomerFixable(charge.reason) },
      { status: 402 },
    );
  }

  // ── The money is taken from here on. Nothing below may answer "failed". ──

  // 🔴 Conditional on still being pending. Two tabs could both have passed the
  // check above; the idempotency key stops Square charging twice for the same
  // ATTEMPT, and this stops the paid transition running twice. A zero-row
  // result means somebody else got there first, which is not a failure.
  const { data: updated, error: updErr } = await sb
    .from('orders')
    .update({ payment_status: 'paid' })
    .eq('id', (order as { id: string }).id)
    .eq('payment_status', 'pending')
    .select()
    .maybeSingle();

  if (updErr) {
    // 🔴 ALERTS. The customer has paid and the order still reads unpaid, so
    // nothing downstream will ship it and no screen says why. This needs a
    // human, and it is exactly the state nobody discovers on their own.
    void reportError('square.paid_unsaved', updErr.message, {
      detail: { order: orderNumber, paymentId: charge.paymentId, amountCents },
    });
    return NextResponse.json({ ok: true, paymentId: charge.paymentId, warning: 'recorded' });
  }

  // 🔴 ITS OWN STATEMENT. PostgREST errors the whole update on one unknown
  // column, so folding these into the write above would mean that until
  // 2026_11_order_square_payment.sql is applied by hand, a successful charge
  // fails to mark its own order paid. Separate, an unapplied migration costs
  // only the recorded payment id.
  {
    const { error: refErr } = await sb
      .from('orders')
      .update({ square_payment_id: charge.paymentId, square_receipt_url: charge.receiptUrl })
      .eq('id', (order as { id: string }).id);
    if (refErr) {
      void reportError('square.reference_unsaved', refErr.message, {
        detail: {
          order: orderNumber,
          paymentId: charge.paymentId,
          hint: 'Apply supabase/migrations/2026_11_order_square_payment.sql — the payment id is not being recorded.',
        },
        alert: false,
      });
    }
  }

  // Points, GA4's purchase, and the receipt — the same path the admin PATCH
  // uses. `updated` is null only when another request won the race above, in
  // which case that request has already done all three.
  if (updated) {
    await applyPaidOrder(
      sb,
      (order as { id: string }).id,
      updated as PaidOrderRow,
      { payment_status: 'pending' },
    );
  }

  return NextResponse.json({ ok: true, paymentId: charge.paymentId });
}
