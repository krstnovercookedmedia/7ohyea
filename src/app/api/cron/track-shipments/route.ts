import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { trackShipment } from '@/lib/shipping';
import { isFinalStatus, type TrackingStatus } from '@/lib/trackingStatus';

// Refresh delivery status on parcels still in the post.
//
// The admin has a per-order "Check delivery" button, but a button only answers
// the question for an order somebody already suspected. This is what makes
// "which parcels are stuck?" answerable without clicking through every row —
// and it is the only way a returned or failed delivery gets noticed at all,
// since nothing else in the system would ever mention it.
//
// Only picks up orders that are:
//   • fulfilled (so a label exists and there is something to ask about), and
//   • not in a FINAL state — delivered, returned or failure never change again,
//     so re-asking is a wasted API call per order per day, forever.
//
// 'unknown' is deliberately NOT final: it usually means the carrier has not
// scanned the parcel yet, and treating it as settled would strand an order in
// limbo the first time a check ran early.

export const dynamic = 'force-dynamic';
// Each order is one HTTP call to a carrier API, done sequentially. The platform
// default (10s) would kill the run partway through, leaving later orders stale
// with nothing saying so.
export const maxDuration = 60;

/** Kept well under maxDuration so the response is always written. */
const BUDGET_MS = 45_000;

/** A ceiling on orders per run, so one huge backlog can't run past the budget. */
const MAX_PER_RUN = 60;

interface Row {
  id: string;
  order_number: string | null;
  carrier: string | null;
  tracking_number: string | null;
  label_txn: string | null;
  label_provider: string | null;
  delivery_status: string | null;
}

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req, { requireSecret: true })) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  reportMissingCronSecret('track-shipments');

  const sb = createServiceClient();
  const started = Date.now();

  const { data, error } = await sb
    .from('orders')
    .select('id,order_number,carrier,tracking_number,label_txn,label_provider,delivery_status')
    .eq('fulfillment_status', 'fulfilled')
    .not('tracking_number', 'is', null)
    // Oldest check first, so a backlog drains fairly instead of the same few
    // orders being re-read every run while others are never reached.
    .order('delivery_checked_at', { ascending: true, nullsFirst: true })
    .limit(MAX_PER_RUN * 3);

  if (error) {
    // A missing column means the migration hasn't been applied. Say so rather
    // than reporting a successful run over zero orders, which is exactly what
    // "nothing to do" looks like.
    void reportError('cron.track.query', error.message, {
      detail: { hint: 'Apply 2026_08_order_delivery_status.sql' },
    });
    return NextResponse.json({ ok: false, error: error.message }, { status: 200 });
  }

  // Filtered here rather than in the query: `delivery_status` may not exist yet
  // on a database where the migration is outstanding, and a `not.in` on a
  // missing column fails the whole select instead of degrading.
  const open = (data ?? []).filter(r => !isFinalStatus((r.delivery_status || 'unknown') as TrackingStatus));

  let checked = 0, delivered = 0, problems = 0, failed = 0;
  const alerts: string[] = [];

  for (const r of open.slice(0, MAX_PER_RUN) as Row[]) {
    if (Date.now() - started > BUDGET_MS) break;

    const res = await trackShipment({
      provider: r.label_provider,
      carrier: r.carrier,
      tracking: r.tracking_number,
      txn: r.label_txn,
    });

    if (res.error) { failed++; continue; }

    const { error: upErr } = await sb.from('orders').update({
      delivery_status: res.status,
      delivery_detail: res.detail || null,
      delivery_checked_at: new Date().toISOString(),
    }).eq('id', r.id);

    if (upErr) { failed++; continue; }

    checked++;
    if (res.status === 'delivered') delivered++;
    if (res.status === 'returned' || res.status === 'failure') {
      problems++;
      alerts.push(`${r.order_number || r.id}: ${res.status}${res.detail ? ` (${res.detail})` : ''}`);
    }
  }

  // A returned or failed parcel is the one outcome nobody finds on their own —
  // it needs a refund, a re-ship or a conversation, and it will sit in the
  // orders table unnoticed otherwise. Reported once per run with the order
  // numbers in it, and this one DOES alert, unlike the read failures above.
  if (alerts.length) {
    void reportError('shipping.delivery.problem', `${alerts.length} parcel(s) returned or failed delivery`, {
      detail: { orders: alerts.slice(0, 20) },
    });
  }

  return NextResponse.json({
    ok: true,
    // Reported separately so a run that read nothing is distinguishable from
    // one with nothing to read — the same reason the prune cron reports counts.
    openBefore: open.length,
    checked,
    delivered,
    problems,
    failed,
    ms: Date.now() - started,
  });
}
