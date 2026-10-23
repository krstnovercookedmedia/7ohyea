import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper } from '@/lib/email';
import { dbToProduct } from '@/lib/productsServer';
import { productAvailable, type Product } from '@/lib/products';
import { absoluteUrl } from '@/lib/seo';
import { reportError } from '@/lib/report';
import { CAMPAIGN_SEND_GAP_MS } from '@/lib/campaign';
import { RESTOCK_MAX_ATTEMPTS, RESTOCK_MAX_PER_RUN, restockEmailHtml, restockSubject } from '@/lib/restockAlert';

// Sends are paced, so a run can take a while; the platform default (10s)
// would kill it mid-list, after some customers were emailed and before their
// rows were stamped — and the next run would email them again.
export const maxDuration = 60;
const BUDGET_MS = 45_000;

interface AlertRow { id: string; product_id: string; email: string; attempts: number | null }

/**
 * Hourly: email everyone waiting on a product that is buyable again.
 * See `restockAlert.ts` for why this is a cron rather than a hook on save.
 *
 * 🔴 It reads the PRODUCTS TABLE DIRECTLY and refuses to run on a failed read.
 * `getProducts()` falls back to the bundled catalogue on an outage — and in
 * that list nothing is out of stock, so a Supabase blip would email every
 * waiting customer that their product is back when it is not. The one email
 * this feature sends would be the one that is wrong.
 *
 * 🔴 `notified_at` is stamped per row, IMMEDIATELY after that row's send
 * succeeds — never in one batch at the end. A run killed half-way must leave
 * the sent rows marked, or the next hour emails them a second time.
 */
export async function GET(req: NextRequest) {
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.restock-alerts');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const started = Date.now();
  const sb = createServiceClient();

  // Oldest first, so a backlog drains fairly. Bounded, not paged: a run only
  // ever needs the next slice, and the rest wait an hour.
  const { data: pending, error } = await sb
    .from('restock_alerts')
    .select('id, product_id, email, attempts')
    .is('notified_at', null)
    .lt('attempts', RESTOCK_MAX_ATTEMPTS)
    .order('created_at', { ascending: true })
    .limit(RESTOCK_MAX_PER_RUN);
  if (error) {
    const migration = error.code === '42P01' ? ' — apply 2026_10_restock_alerts.sql' : '';
    await reportError('cron.restock-alerts.read', `${error.message}${migration}`);
    return NextResponse.json({ error: `Could not read restock requests${migration}` }, { status: 500 });
  }
  const rows = (pending || []) as AlertRow[];
  if (!rows.length) return NextResponse.json({ ok: true, pending: 0, sent: 0 });

  const ids = [...new Set(rows.map(r => r.product_id))];
  const { data: prodRows, error: prodErr } = await sb
    .from('products').select('*').in('id', ids).eq('active', true);
  if (prodErr) {
    await reportError('cron.restock-alerts.products', prodErr.message);
    return NextResponse.json({ error: 'Could not read products; nothing sent.' }, { status: 500 });
  }
  const buyable = new Map<string, Product>();
  for (const r of prodRows || []) {
    const p = dbToProduct(r);
    if (productAvailable(p)) buyable.set(p.id, p);
  }

  let sent = 0, failed = 0, skipped = 0;
  for (const row of rows) {
    const p = buyable.get(row.product_id);
    if (!p) { skipped++; continue; }
    if (Date.now() - started > BUDGET_MS) break;

    const ok = await sendEmail(
      row.email,
      restockSubject(p.name),
      emailWrapper(restockEmailHtml(p.name, absoluteUrl(`/product/${p.id}`))),
      undefined,
      { kind: 'restock_alert' },
    );
    if (ok) {
      const { error: markErr } = await sb.from('restock_alerts')
        .update({ notified_at: new Date().toISOString() }).eq('id', row.id);
      // The email is out; a row we could not stamp will be emailed again next
      // hour. Worth a row in the log — it is the one way this double-sends.
      if (markErr) void reportError('cron.restock-alerts.mark', markErr.message, { detail: { id: row.id }, alert: false });
      sent++;
    } else {
      // sendEmail returns false rather than throwing. Count the attempt so a
      // dead address stops being retried after RESTOCK_MAX_ATTEMPTS.
      await sb.from('restock_alerts')
        .update({ attempts: (row.attempts ?? 0) + 1, last_error: 'send refused' }).eq('id', row.id);
      failed++;
    }
    if (CAMPAIGN_SEND_GAP_MS) await new Promise(r => setTimeout(r, CAMPAIGN_SEND_GAP_MS));
  }

  return NextResponse.json({ ok: true, pending: rows.length, sent, failed, waiting: skipped });
}
