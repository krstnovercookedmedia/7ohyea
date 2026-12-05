import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { squareConfig } from '@/lib/squarePayment';
import { listRecentPayments, matchPaymentsToOrders } from '@/lib/squarePaymentLookup';
import { settleOrderFromSquare } from '@/lib/squareSettle';

/**
 * Which unpaid card orders have been paid on Square's hosted page?
 *
 * 🔴 **THE STORE HAD NO WAY TO KNOW, and that is the fault this closes.** A
 * hosted payment link takes the money at Square and tells us nothing, so every
 * card order placed that way stayed `pending` for ever: no receipt, no loyalty
 * points, no GA4 purchase, nothing off the admin's pending list, and — the
 * report that started this — a confirmation email still saying "pay now" to
 * somebody who already had. Reconciliation was a human reading Square's
 * dashboard against the orders table by name and amount.
 *
 * 🔴 **POLLING, NOT A WEBHOOK, and the reason is not technical.** A webhook
 * means registering `7ohyea.ca` in Square's dashboard for them to call — a
 * permanent, explicit record of this storefront against the account, which is
 * the one thing the owner asked to avoid while the category question is
 * unresolved. See `squarePaymentLookup.ts`.
 *
 * ⚠️ **The lag this leaves is bounded and is NOT on the customer's path.**
 * `/pay` asks Square directly at the moment of a click, so nobody can be shown
 * a payment form for an order they have already settled however stale this
 * sweep is. What waits on the sweep is the receipt and the admin's list.
 */

export const dynamic = 'force-dynamic';

// One Square listing, then a settle per matched order — each of which sends an
// email and writes the loyalty ledger. Well under this in the normal case.
// ⚠️ Build output: needs a deploy to take effect.
export const maxDuration = 60;

/**
 * How far back to ask Square for payments.
 *
 * ⚠️ Generous against the schedule on purpose: the sweep runs every ten
 * minutes, so 48 hours is ~288× overlap. That is what makes a missed run, a
 * deploy, or an outage cost nothing — the next run picks the payment up. A
 * window the size of the interval would turn any gap into a payment nobody
 * ever matches.
 */
export const PAYMENT_WINDOW_HOURS = 48;

/**
 * How far back to look for orders still waiting to be paid.
 *
 * ⚠️ It must be LONGER than the payment window, never shorter: a payment that
 * lands today may belong to an order placed three weeks ago, and an order
 * window of 48 hours would leave it unmatched for ever while the payment sat
 * plainly in the list.
 */
export const ORDER_WINDOW_DAYS = 30;

/**
 * Orders examined per run.
 *
 * ⚠️ A ceiling on a runaway, not a working limit — and crossing it is
 * REPORTED rather than silently trimming the list, which is the Supabase
 * 1000-row cap in a new place. Ordered oldest-first so a backlog drains from
 * the end that has been waiting longest.
 */
export const MAX_PENDING_ORDERS = 400;

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.square-payments');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const cfg = squareConfig();
  if (!cfg.configured) {
    // Not an error: a deployment with no Square credentials takes no card
    // payments through this path at all. Reported once rather than alerting,
    // because a silent "ok, 0 settled" is indistinguishable from a healthy run
    // and would hide a credential that went missing.
    void reportError('cron.square-payments.config', 'Square is not configured; no payments can be reconciled', {
      detail: { missing: cfg.missing }, alert: false,
    });
    return NextResponse.json({ ok: true, skipped: 'not-configured' });
  }

  // After the guard, never before — the service key bypasses RLS.
  const sb = createServiceClient();
  const since = new Date(Date.now() - ORDER_WINDOW_DAYS * 24 * 3600_000).toISOString();

  const { data, error } = await sb
    .from('orders')
    .select('id, order_number, total, created_at')
    .eq('payment_method', 'card')
    .eq('payment_status', 'pending')
    .gte('created_at', since)
    .order('created_at', { ascending: true })
    .limit(MAX_PENDING_ORDERS);

  if (error) {
    // 🔴 A 500, never a healthy zero. "0 pending orders, nothing to settle"
    // from a broken query is a clean bill of health nobody earned, and it
    // would hide every unmatched payment for as long as the query stayed
    // broken — the `dbFallback.ts` rule, and the one the Reports route had to
    // learn live.
    void reportError('cron.square-payments.read', error.message);
    return NextResponse.json({ error: 'orders unreadable' }, { status: 500 });
  }

  const pending = (data || []) as Array<{ id: string; order_number: string; total?: number }>;
  if (!pending.length) return NextResponse.json({ ok: true, pending: 0, settled: 0 });

  if (pending.length >= MAX_PENDING_ORDERS) {
    void reportError('cron.square-payments.backlog', 'pending card orders hit the per-run ceiling', {
      detail: { ceiling: MAX_PENDING_ORDERS },
    });
  }

  const listed = await listRecentPayments(
    new Date(Date.now() - PAYMENT_WINDOW_HOURS * 3600_000).toISOString(),
  );
  if (!listed.ok) {
    void reportError('cron.square-payments.list', listed.reason, { detail: { detail: listed.detail } });
    return NextResponse.json({ error: 'square unreachable' }, { status: 502 });
  }
  if (listed.truncated) {
    // 🔴 The page limit was reached with a cursor still outstanding, so the
    // OLDEST payments in the window are missing — which is precisely where an
    // unmatched one would be. Reported, because taking this list as complete
    // is how an order stays unpaid with everything looking fine.
    void reportError('cron.square-payments.truncated', 'Square payment list was truncated; older payments were not read', {
      detail: { read: listed.payments.length, windowHours: PAYMENT_WINDOW_HOURS },
    });
  }

  const pairs = matchPaymentsToOrders(pending, listed.payments);

  let settled = 0;
  let failed = 0;
  let mismatched = 0;
  for (const { order, payment } of pairs) {
    // ⚠️ Sequentially. Each settle sends a receipt, and Resend's limit is two
    // a second — the pacing the campaign sender has had since it was written,
    // and the throttling that made real receipts go missing before it did.
    const outcome = await settleOrderFromSquare(sb, order, payment);
    if (outcome === 'paid') settled++;
    else if (outcome === 'mismatch') mismatched++;
    else if (outcome === 'failed') failed++;
  }

  return NextResponse.json({
    ok: true,
    pending: pending.length,
    payments: listed.payments.length,
    matched: pairs.length,
    settled,
    mismatched,
    failed,
  });
}
