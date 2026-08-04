import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { cronAuthorized } from '@/lib/cron';

// Housekeeping for the two tables that grow without bound.
//
//   error_log    — prune_error_log() drops rows unseen for 90 days
//   rate_limits  — prune_rate_limits() drops buckets untouched for a day whose
//                  lockout has already expired
//
// Both functions existed since their own migrations but nothing ever called them
// on a schedule, so both tables only ever grew. Harmless at current traffic;
// rate_limits is the one that would bite first, since its keys include client IP
// and a spoofed-IP flood mints a row per distinct value.
//
// ONE route for both, deliberately. Vercel counts cron *jobs* against the plan
// limit (Hobby allows very few and daily-only), and vercel.json already defines
// four. Two more entries for two one-line RPC calls would spend that budget for
// no reason, and any future pruning belongs here too.

export const dynamic = 'force-dynamic';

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
    if (!process.env.CRON_SECRET) {
      await reportError('cron.prune.config', new Error('CRON_SECRET is not set; pruning cannot run'));
    }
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

  const failed = Object.values(results).some(r => (r as { error?: boolean }).error);
  return NextResponse.json({ ok: !failed, ...results }, { status: failed ? 500 : 200 });
}
