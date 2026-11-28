import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, signUnsubscribeToken } from '@/lib/email';
import { renderEmail } from '@/lib/emailTemplates';
import { absoluteUrl } from '@/lib/seo';
import { reportError } from '@/lib/report';
import { fetchAllRows } from '@/lib/pagedRows';
import { CAMPAIGN_SEND_GAP_MS } from '@/lib/campaign';
import { suppressedAmong, SUPPRESSION_MIGRATION } from '@/lib/emailSuppression';
import {
  REORDER_MAX_PER_RUN, ensureUnsubscribe, readSince, selectReorderReminders, type ReorderOrderRow,
} from '@/lib/reorderReminder';

// Paced sends; the platform default (10s) would kill a run mid-list after some
// customers were emailed and before their orders were stamped.
export const maxDuration = 60;
const BUDGET_MS = 45_000;

/**
 * Daily: one "time to restock?" email per subscribed customer whose most
 * recent order arrived REORDER_REMINDER_DAYS ago. Rules in `reorderReminder.ts`.
 *
 * 🔴 It REFUSES (500) rather than sending in three cases, each of which would
 * otherwise mail the wrong people:
 * - `orders.reorder_reminded_at` missing (migration not applied) — no dedup
 *   means the same customer is emailed EVERY DAY for the whole window;
 * - any read failing or truncated (orders, subscribers) — a partial picture of
 *   orders mistakes an older order for the most recent one;
 * - the suppression list unreadable for a reason other than not existing.
 *
 * 🔴 `reorder_reminded_at` is stamped per order IMMEDIATELY after its send
 * succeeds, never in a batch at the end — a killed run must leave the sent
 * ones marked, or tomorrow emails them again (the restock-alerts rule).
 */
export async function GET(req: NextRequest) {
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.reorder-reminder');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const started = Date.now();
  const sb = createServiceClient();

  // PAGED — a plain select is silently capped at 1000 rows (pagedRows.ts).
  // Naming `reorder_reminded_at` is also the migration check: PostgREST
  // refuses a select naming an unknown column.
  const ordersRead = await fetchAllRows<ReorderOrderRow>(
    (from, to) => sb.from('orders')
      .select('id, order_number, email, created_at, fulfillment_status, payment_status, delivery_status, delivery_checked_at, reorder_reminded_at', { count: 'exact' })
      .gte('created_at', readSince(started))
      .order('created_at', { ascending: true })
      .range(from, to),
  );
  if (ordersRead.error) {
    const missing = /reorder_reminded_at/.test(ordersRead.error);
    const hint = missing ? ` — apply ${SUPPRESSION_MIGRATION}` : '';
    await reportError('cron.reorder-reminder.read', `${ordersRead.error}${hint}`);
    return NextResponse.json({ error: `Could not read orders${hint}; nothing sent.` }, { status: 500 });
  }
  if (ordersRead.truncated) {
    await reportError('cron.reorder-reminder.read', 'orders read was truncated; refusing to guess the most recent order');
    return NextResponse.json({ error: 'Orders read was truncated; nothing sent.' }, { status: 500 });
  }

  const subsRead = await fetchAllRows<{ email: string }>(
    (from, to) => sb.from('subscribers').select('email', { count: 'exact' }).range(from, to),
  );
  if (subsRead.error || subsRead.truncated) {
    await reportError('cron.reorder-reminder.subscribers', subsRead.error || 'subscriber read truncated');
    return NextResponse.json({ error: 'Could not read the subscriber list; nothing sent.' }, { status: 500 });
  }
  const subscribed = new Set(subsRead.rows.map(r => String(r.email || '').trim().toLowerCase()).filter(Boolean));

  // Narrow to subscribed addresses first, so the suppression check asks about
  // the people who could actually be mailed.
  const pre = selectReorderReminders(ordersRead.rows, { subscribed, suppressed: new Set(), now: started });
  if (!pre.length) return NextResponse.json({ ok: true, eligible: 0, sent: 0 });

  const supp = await suppressedAmong(pre.map(c => c.email), sb);
  if (supp.error) {
    await reportError('cron.reorder-reminder.suppression', supp.error);
    return NextResponse.json({ error: 'Could not read the suppression list; nothing sent.' }, { status: 500 });
  }
  const due = selectReorderReminders(ordersRead.rows, {
    subscribed, suppressed: supp.suppressed, now: started, limit: REORDER_MAX_PER_RUN,
  });

  const accountUrl = absoluteUrl('/account');
  let sent = 0, failed = 0;
  for (const c of due) {
    if (Date.now() - started > BUDGET_MS) break;
    const unsubscribeUrl = `${absoluteUrl('/api/unsubscribe')}?e=${encodeURIComponent(c.email)}&t=${signUnsubscribeToken(c.email)}`;
    const { subject, html } = await renderEmail('reorder_reminder', { accountUrl, unsubscribeUrl });
    const ok = await sendEmail(c.email, subject, ensureUnsubscribe(html, unsubscribeUrl), undefined, {
      kind: 'reorder_reminder', orderNumber: c.orderNumber ?? undefined,
    });
    if (ok) {
      sent++;
      const { error: stampErr } = await sb.from('orders')
        .update({ reorder_reminded_at: new Date().toISOString() }).eq('id', c.orderId);
      if (stampErr) {
        // The mail went; without the stamp tomorrow sends it again. Stop the
        // run rather than compound that for everyone after this one.
        await reportError('cron.reorder-reminder.stamp', stampErr.message, { detail: { order: c.orderNumber } });
        break;
      }
    } else {
      // Not stamped, so tomorrow retries it — the usual cause is the
      // provider's rate limit, not the address.
      failed++;
    }
    if (CAMPAIGN_SEND_GAP_MS > 0) await new Promise(r => setTimeout(r, CAMPAIGN_SEND_GAP_MS));
  }
  if (failed) {
    void reportError('cron.reorder-reminder.send', `${failed} reorder reminder(s) refused by the provider`, { alert: false });
  }
  return NextResponse.json({ ok: true, eligible: due.length, sent, failed });
}
