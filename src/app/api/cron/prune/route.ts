import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';

// Housekeeping for the two tables that grow without bound, plus one column that
// must not keep what it holds.
//
//   error_log    — prune_error_log() drops rows unseen for 90 days
//   rate_limits  — prune_rate_limits() drops buckets untouched for a day whose
//                  lockout has already expired
//   orders       — client_ip is BLANKED after ORDER_IP_RETENTION_DAYS; the row
//                  itself is never touched
//
// Both functions existed since their own migrations but nothing ever called them
// on a schedule, so both tables only ever grew. Harmless at current traffic;
// rate_limits is the one that would bite first, since its keys include client IP
// and a spoofed-IP flood mints a row per distinct value.
//
// ONE route for all of it, deliberately. Vercel counts cron *jobs* against the
// plan limit (Hobby allows very few and daily-only), and vercel.json already
// defines four. More entries for a few one-line statements would spend that
// budget for no reason, and any future pruning belongs here too.

export const dynamic = 'force-dynamic';

/**
 * 🔴 HOW LONG AN ORDER KEEPS THE ADDRESS IT WAS PLACED FROM. 30 days — the
 * owner's call, 2026-10-11, answering the question `2026_10_order_client_ip.sql`
 * deliberately left open.
 *
 * An IP is personal data under PIPEDA, which says it must not outlive the
 * purpose it was collected for — and that purpose is investigating abuse, which
 * is weeks, not the lifetime of an order record. A complaint reaches this store
 * through a customer, then Kyle, then days; a month is comfortably past that and
 * still bounded.
 *
 * ⚠️ This is a RETENTION window, not a ban window. Nothing here blocks anybody,
 * and an IP ban is worth less than it sounds in any case: a residential address
 * rotates, and carrier NAT means a block can catch bystanders while missing
 * anyone deliberate. The column exists to make an incident ANSWERABLE, which is
 * a different and more durable thing.
 */
const ORDER_IP_RETENTION_DAYS = 30;

interface PruneTask {
  /** Table to measure, so the response reports real numbers. */
  table: string;
  /** security definer RPC that does the delete. */
  rpc: string;
  scope: string;
}

const TASKS: PruneTask[] = [
  { table: 'error_log',   rpc: 'prune_error_log',   scope: 'cron.prune.error_log' },
  { table: 'rate_limits', rpc: 'prune_rate_limits', scope: 'cron.prune.rate_limits' },
];

/**
 * Blank `orders.client_ip` on anything past the window.
 *
 * 🔴 AN UPDATE TO NULL, NEVER A ROW DELETE. The order is a financial record and
 * has to survive; only the address goes. The migration says this in as many
 * words, because "prune" beside two row-deleting RPCs is exactly the reading
 * that would destroy a year of orders.
 *
 * 🔴 `.not('client_ip', 'is', null)` is load-bearing twice over. Without it the
 * statement rewrites NULL over NULL on every order older than the window, every
 * single day — a growing pile of pointless row writes — and `count` then reports
 * all of them as "cleared", so the one number on the response stops meaning
 * anything at all.
 */
async function scrubOrderIps(sb: ReturnType<typeof createServiceClient>) {
  const cutoff = new Date(Date.now() - ORDER_IP_RETENTION_DAYS * 86_400_000).toISOString();
  const { count, error } = await sb
    .from('orders')
    .update({ client_ip: null }, { count: 'exact' })
    .lt('created_at', cutoff)
    .not('client_ip', 'is', null);
  if (error) throw new Error(error.message);
  // Exact, unlike the before/after subtraction the RPC tasks have to settle for:
  // PostgREST reports the rows the statement actually touched.
  return { days: ORDER_IP_RETENTION_DAYS, cutoff, cleared: count ?? null };
}

async function countRows(
  sb: ReturnType<typeof createServiceClient>,
  table: string,
): Promise<number | null> {
  const { count, error } = await sb.from(table).select('*', { count: 'exact', head: true });
  return error ? null : count ?? null;
}

export async function GET(req: NextRequest) {
  // Fails CLOSED, unlike the older cron routes. Those send email and read data,
  // so running unauthenticated is merely noisy; this one issues DELETEs. Today an
  // anonymous caller couldn't do real harm — both functions only remove rows past
  // their cutoff, and prune_rate_limits leaves live lockouts alone so it can't
  // clear an active block — but that safety rests on the SQL bodies staying that
  // way, which is a poor thing for an open endpoint to depend on.
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.prune');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const sb = createServiceClient();
  const results: Record<string, unknown> = {};

  for (const task of TASKS) {
    // Each task is independent: one failing RPC must not skip the other, or a
    // permanent failure on the first table quietly stops the second from ever
    // being pruned.
    try {
      const before = await countRows(sb, task.table);
      const { error } = await sb.rpc(task.rpc);
      if (error) throw new Error(error.message);
      const after = await countRows(sb, task.table);

      results[task.table] = {
        before,
        after,
        // Approximate by construction: rows can arrive between the two counts.
        // Reported as "removed" rather than guaranteed-exact, which is enough to
        // tell a working job from one that isn't deleting anything.
        removed: before !== null && after !== null ? Math.max(0, before - after) : null,
      };
    } catch (err) {
      await reportError(task.scope, err);
      results[task.table] = { error: true };
    }
  }

  // Independent of the loop above, for the reason the tasks are independent of
  // each other: a different table and a different statement, so a failure here
  // must not skip the two RPC prunes, nor be skipped by them.
  try {
    results.order_ips = await scrubOrderIps(sb);
  } catch (err) {
    await reportError('cron.prune.order_ips', err, {
      // ⚠️ The likely cause on any environment but this one. PostgREST refuses a
      // statement naming a column that does not exist, and the message says only
      // that — which reads as a code fault rather than an unapplied migration.
      detail: { hint: 'if this names client_ip, 2026_10_order_client_ip.sql is not applied' },
    });
    results.order_ips = { error: true };
  }

  const failed = Object.values(results).some(r => (r as { error?: boolean }).error);
  return NextResponse.json({ ok: !failed, ...results }, { status: failed ? 500 : 200 });
}
