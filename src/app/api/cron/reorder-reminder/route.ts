import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, signUnsubscribeToken } from '@/lib/email';
import { renderEmail } from '@/lib/emailTemplates';
import { absoluteUrl } from '@/lib/seo';
import { reportError } from '@/lib/report';
import { fetchAllRows } from '@/lib/pagedRows';
import { CAMPAIGN_SEND_GAP_MS } from '@/lib/campaign';
import { suppressedAmong } from '@/lib/emailSuppression';
import {
  REORDER_MAX_PER_RUN, ensureUnsubscribe, readSince, selectReorderReminders, type ReorderOrderRow,
} from '@/lib/reorderReminder';

// Paced sends; the platform default (10s) would kill a run mid-list.
export const maxDuration = 60;
const BUDGET_MS = 45_000;

/**
 * Daily: one "time to restock?" email per subscribed customer whose most
 * recent order arrived REORDER_REMINDER_DAYS ago. Rules in `reorderReminder.ts`.
 *
 * 🔴 DEDUP IS READ FROM `email_log`, NOT A COLUMN ON `orders` (2026-11-28).
 * It used to stamp `orders.reorder_reminded_at`, which needs a migration the
 * owner could not run (no Supabase access). `sendEmail` already writes one
 * `email_log` row per accepted send, carrying the kind and the order number,
 * so "has this order been reminded?" is answered by a row that exists anyway.
 * The log keeps 180 days (prune_email_log), far longer than the 75-day read
 * window, so a reminder can never age out of the log and be sent again.
 *
 * 🔴 It REFUSES (500) rather than sending when anything it depends on cannot
 * be read — orders, subscribers, the email log, or the suppression list for a
 * reason other than not existing. A missing log in particular means no dedup,
 * i.e. the same customer emailed EVERY DAY for the whole window.
 *
 * 🔴 After EVERY accepted send it reads the log row back, and stops the run if
 * it is not there. `sendEmail` swallows a failed log write by design (logging
 * must never break mail), which is exactly the case where tomorrow would send
 * it again. The restock-alerts rule: mark each one as it goes, never in a
 * batch at the end.
 */
export async function GET(req: NextRequest) {
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.reorder-reminder');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const started = Date.now();
  const sb = createServiceClient();

  // PAGED — a plain select is silently capped at 1000 rows (pagedRows.ts).
  // `reorder_reminded_at` is deliberately NOT named: it may not exist (the
  // migration is optional now), and PostgREST refuses a select naming an
  // unknown column.
  const ordersRead = await fetchAllRows<ReorderOrderRow>(
    (from, to) => sb.from('orders')
      .select('id, order_number, email, created_at, fulfillment_status, payment_status, delivery_status, delivery_checked_at', { count: 'exact' })
      .gte('created_at', readSince(started))
      .order('created_at', { ascending: true })
      .range(from, to),
  );
  if (ordersRead.error) {
    await reportError('cron.reorder-reminder.read', ordersRead.error);
    return NextResponse.json({ error: 'Could not read orders; nothing sent.' }, { status: 500 });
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

  // Which orders have already been reminded, from the email log. Same window
  // as the orders read: a reminder is sent at most MAX_AGE days after an
  // order, so one sent for any order in that window is in this range too.
  const logRead = await fetchAllRows<{ order_number: string | null }>(
    (from, to) => sb.from('email_log')
      .select('order_number', { count: 'exact' })
      .eq('kind', 'reorder_reminder')
      .eq('status', 'sent')
      .gte('created_at', readSince(started))
      .range(from, to),
  );
  if (logRead.error || logRead.truncated) {
    await reportError('cron.reorder-reminder.log', logRead.error || 'email_log read truncated');
    return NextResponse.json({ error: 'Could not read the email log, so cannot tell who was already reminded; nothing sent.' }, { status: 500 });
  }
  const reminded = new Set(logRead.rows.map(r => r.order_number).filter((n): n is string => !!n));

  // Narrow to subscribed addresses first, so the suppression check asks about
  // the people who could actually be mailed.
  const pre = selectReorderReminders(ordersRead.rows, { subscribed, suppressed: new Set(), reminded, now: started });
  if (!pre.length) return NextResponse.json({ ok: true, eligible: 0, sent: 0 });

  const supp = await suppressedAmong(pre.map(c => c.email), sb);
  if (supp.error) {
    await reportError('cron.reorder-reminder.suppression', supp.error);
    return NextResponse.json({ error: 'Could not read the suppression list; nothing sent.' }, { status: 500 });
  }
  const due = selectReorderReminders(ordersRead.rows, {
    subscribed, suppressed: supp.suppressed, reminded, now: started, limit: REORDER_MAX_PER_RUN,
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
      // Read the log row back: it is the only record that this order was
      // reminded. Missing means tomorrow sends it again, so stop the run
      // rather than compound that for everyone after this one.
      const { count, error: logErr } = await sb.from('email_log')
        .select('id', { count: 'exact', head: true })
        .eq('kind', 'reorder_reminder').eq('status', 'sent').eq('order_number', c.orderNumber as string);
      if (logErr || !count) {
        await reportError('cron.reorder-reminder.unlogged',
          `reorder reminder sent but not found in email_log${logErr ? `: ${logErr.message}` : ''}`,
          { detail: { order: c.orderNumber } });
        break;
      }
    } else {
      // Not logged as sent, so tomorrow retries it — the usual cause is the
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
