import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { squareConfig, toCents } from '@/lib/squarePayment';
import { createOrderPaymentLink } from '@/lib/squarePaymentLink';
import { findSettledPaymentForOrder } from '@/lib/squarePaymentLookup';
import { settleOrderFromSquare } from '@/lib/squareSettle';

/**
 * Branded payment redirect: sends the customer from 7ohyea.ca/pay to the
 * card payment page, so the raw processor URL isn't exposed inline.
 *
 * 🔴 **IT NOW CHECKS WHETHER THE ORDER IS ALREADY PAID FIRST, and that is
 * the point of the rewrite.** The pay button sits in the confirmation email
 * for ever, and the hosted page will happily take the money a second time
 * with the right amount in front of the customer. Reported from a real test:
 * paid through the link, then the email still said pay.
 *
 * 🔴 **EVERY FAILURE FALLS THROUGH TO THE SHARED LINK.** A customer with a
 * card in their hand must never meet an error page from this route — so a
 * missing order, an unreachable database, an unconfigured Square and a
 * refused link all end at the same redirect the store has used for months.
 * The same rule `quoteToken.ts` follows: a bug here can cost a per-order link
 * and never a sale.
 *
 * ⚠️ `?order=` is OPTIONAL and its absence is normal — every confirmation
 * email sent before this shipped links here without one. Those keep working
 * exactly as they did.
 */

// A Square lookup sits inside this request. The platform default is 10s and
// SQUARE_TIMEOUT_MS alone is 15.
// ⚠️ Build output: needs a deploy to take effect.
export const maxDuration = 30;
export const dynamic = 'force-dynamic';

// Optional hardcoded fallback — the shared Square hosted page, which takes a
// CUSTOMER-ENTERED amount and carries no order reference. It stays as the
// floor under every failure above, and as what older emails point at.
const PAYMENT_LINK_FALLBACK = 'https://square.link/u/e5PKWoZq';

/**
 * How far back to ask Square about this order's payment.
 *
 * ⚠️ Measured from the ORDER, never a flat window from now. A flat 30 days
 * would list thousands of payments on every click and page through all of
 * them; from the order's own timestamp a fresh order looks back minutes. The
 * cap is only a floor under a very old order.
 */
export const PAY_LOOKBACK_MAX_DAYS = 30;

function sharedLink(): string {
  return process.env.PAYMENT_LINK
    || process.env.NEXT_PUBLIC_PAYMENT_LINK
    || PAYMENT_LINK_FALLBACK;
}

function lookbackFrom(createdAt: unknown): string {
  const floor = Date.now() - PAY_LOOKBACK_MAX_DAYS * 24 * 60 * 60 * 1000;
  const made = Date.parse(String(createdAt || ''));
  const from = Number.isFinite(made) ? Math.max(made, floor) : floor;
  // A minute of slack: the order row is written a moment before the customer
  // can possibly have paid, and clock skew between us and Square is real.
  return new Date(from - 60_000).toISOString();
}

export async function GET(req: NextRequest) {
  const link = sharedLink();
  const orderNumber = (req.nextUrl.searchParams.get('order') || '').trim().toUpperCase();

  const paidPage = (review = false) => {
    const url = new URL('/pay/paid', req.url);
    if (orderNumber) url.searchParams.set('order', orderNumber);
    // A payment landed that does not match the total. The customer must NOT be
    // shown a pay form — that is how one gets charged twice — but they must
    // not be told everything is settled either. One honest sentence apart.
    if (review) url.searchParams.set('review', '1');
    return NextResponse.redirect(url, 302);
  };
  const fallback = () => {
    if (link) return NextResponse.redirect(link, 302);
    // Not configured at all — somewhere useful rather than a raw error. The
    // checkout screen still offers e-Transfer and crypto.
    return NextResponse.redirect(new URL('/contact?reason=card-payment', req.url), 302);
  };

  // No order on the link: an email sent before this shipped. Behave exactly as
  // the route always has.
  if (!orderNumber) return fallback();

  try {
    const sb = createServiceClient();
    // 🔴 `.maybeSingle()`, so "no such order" and "the database is
    // unreachable" are different answers rather than one error. Same rule as
    // /api/blog/[slug] and the SDK pay route.
    const { data: order, error } = await sb
      .from('orders')
      .select('id, order_number, payment_status, total, created_at')
      .eq('order_number', orderNumber)
      .maybeSingle();

    if (error) {
      void reportError('pay.order_read', error.message, {
        detail: { order: orderNumber }, alert: false,
      });
      return fallback();
    }
    // An order number that resolves to nothing is a typo or a stale link, not
    // a reason to refuse somebody who wants to pay.
    if (!order) return fallback();

    const row = order as { id: string; order_number: string; payment_status?: string; total?: number; created_at?: string };

    // Already settled in our own records — no Square call needed.
    if (String(row.payment_status || '').toLowerCase() === 'paid') return paidPage();

    const cfg = squareConfig();
    if (!cfg.configured) return fallback();

    // 🔴 THE LIVE CHECK. This is what removes the polling lag from the one
    // place it could cost a customer money: paid two minutes ago, sweep not
    // yet run, clicking the email button again.
    const found = await findSettledPaymentForOrder(row.order_number, lookbackFrom(row.created_at));
    if (found.ok && found.payment) {
      // Mark it paid on the way past. The customer gets their receipt and the
      // order leaves the pending list without waiting for the cron.
      const outcome = await settleOrderFromSquare(sb, row, found.payment);
      if (outcome === 'failed') {
        void reportError('pay.settle_failed', 'order could not be marked paid from /pay', {
          detail: { order: row.order_number, paymentId: found.payment.id },
        });
      }
      // 🔴 EVERY outcome ends here, `failed` and `mismatch` included. A
      // payment for this order exists at Square; whatever went wrong on our
      // side, putting a payment form in front of this customer would take the
      // money a second time — which is the whole fault this rewrite exists to
      // close. The reporting above is what gets it fixed.
      return paidPage(outcome === 'mismatch');
    }
    if (!found.ok) {
      // Square unreachable. Not a reason to stop somebody paying — fall
      // through, at the cost of the duplicate-payment guard for this click.
      void reportError('pay.square_lookup', found.reason, {
        detail: { order: row.order_number, detail: found.detail }, alert: false,
      });
    }

    // Unpaid. A link of this order's own, with the amount already filled in,
    // so nobody retypes it wrong.
    const amountCents = toCents(Number(row.total ?? 0));
    const made = await createOrderPaymentLink({
      orderNumber: row.order_number,
      amountCents,
      currency: 'CAD',
    });
    if (made.ok) return NextResponse.redirect(made.url, 302);

    void reportError('pay.link_create', made.reason, {
      detail: { order: row.order_number, detail: made.detail }, alert: false,
    });
    return fallback();
  } catch (err) {
    // Nothing in this route may throw at a customer.
    void reportError('pay.unhandled', err instanceof Error ? err.message : String(err), {
      detail: { order: orderNumber }, alert: false,
    });
    return fallback();
  }
}
