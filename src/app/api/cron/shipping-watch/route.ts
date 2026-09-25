import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { FLAT_RATE_FALLBACK } from '@/lib/shippingRates';
import {
  judgeFlatRate, sharePct, WATCH_WINDOW_HOURS, MAX_FLAT_SHARE, MIN_FLAT_TO_ALERT,
} from '@/lib/shippingWatch';

// Daily: how many of yesterday's orders paid the flat fallback?
//
// The four known causes of a flat-$25 order are fixed and instrumented. This is
// for the fifth. It cannot prevent one — nothing can — but it turns "a customer
// tells Kyle, Kyle tells Kristine, days later" into a mail the morning after.
//
// 🔴 IT READS THE ORDERS TABLE, NOT `error_log`, AND THAT IS THE POINT.
// `error_log` records the causes somebody has already thought to instrument:
// three of the four wrote nothing until the report that found them, and the
// fourth wrote nothing by construction. The orders table records the OUTCOME —
// what the customer was actually charged — so it sees a cause nobody has
// imagined yet, which is the only kind left.

export const dynamic = 'force-dynamic';

/** Two aggregate counts. Nowhere near the platform default, but stated. */
export const maxDuration = 30;

async function countOrders(
  sb: ReturnType<typeof createServiceClient>,
  since: string,
  flatOnly: boolean,
): Promise<number> {
  let q = sb.from('orders').select('*', { count: 'exact', head: true }).gte('created_at', since);
  // 🔴 Matched on the AMOUNT, not on `shipping_method` being null. A flat-rate
  // order can carry a label: `validateShipping` returns the customer's own
  // `claimedLabel` when their claim already equals the fallback, which is
  // precisely the fourth cause's signature. Keying on the label would therefore
  // miss the one cause this check was built after.
  //
  // ⚠️ Known and accepted: a carrier quoting exactly $25.00 is counted as flat.
  // It errs toward alerting, which is the right direction for a tripwire, and
  // the alert carries the counts so a human can see what it caught.
  if (flatOnly) q = q.eq('shipping', FLAT_RATE_FALLBACK);
  const { count, error } = await q;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.shipping-watch');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // After the guard, never before — the rule the admin-route sweep enforces
  // next door, and the same reasoning applies to a service-key client here.
  const sb = createServiceClient();
  const since = new Date(Date.now() - WATCH_WINDOW_HOURS * 3600_000).toISOString();

  let orders: number;
  let flat: number;
  try {
    // Sequential rather than raced: two `head: true` counts are cheap, and a
    // failure on the second must not leave the first's number looking like an
    // answer.
    orders = await countOrders(sb, since, false);
    flat = await countOrders(sb, since, true);
  } catch (err) {
    // 🔴 Reported, and the run is a FAILURE rather than a silent zero. A watch
    // that cannot read the table must not answer "0 of 0, all healthy" — that
    // is a clean bill of health it did not earn, and it would hide the very
    // spike it exists to find for as long as the query stayed broken.
    await reportError('cron.shipping-watch.read', err);
    return NextResponse.json({ ok: false, error: 'count failed' }, { status: 500 });
  }

  const verdict = judgeFlatRate({ orders, flat });

  if (verdict.alert) {
    // ⚠️ The numbers live in the MESSAGE, not only the detail. `record_error`
    // fingerprints on the message with digits collapsed to `#`, so every firing
    // shares one row and one alert per hour however many days it runs — while
    // the mail itself still states the counts, which is what says whether the
    // threshold is wrong or the store is.
    await reportError(
      'shipping.flat.spike',
      `${flat} of ${orders} orders (${sharePct(verdict.share)}%) in the last ${WATCH_WINDOW_HOURS}h were charged the flat $${FLAT_RATE_FALLBACK}`,
      {
        detail: {
          orders, flat,
          sharePct: sharePct(verdict.share),
          thresholdPct: sharePct(MAX_FLAT_SHARE),
          minFlat: MIN_FLAT_TO_ALERT,
          // Where to look next, in the order that answers it fastest. Named
          // here because the person reading the mail at 3am is not the person
          // who wrote the four fixes.
          next: 'check error_log for shipping.fallback (a row = the re-quote ran and missed) vs shipping.flat (no row = committed at the fallback before quoting)',
        },
      },
    );
  }

  // The counts are returned whatever the verdict, so hitting this by hand with
  // the secret answers "how often is this happening?" without waiting for it to
  // cross the line.
  return NextResponse.json({ ok: true, orders, flat, ...verdict });
}
