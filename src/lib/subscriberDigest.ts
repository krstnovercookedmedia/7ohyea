import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper, adminEmails } from '@/lib/email';
import { fetchAllRows } from '@/lib/pagedRows';

// Emails the team the new newsletter signups for the period, with a CSV to
// import. Shared by the daily cron and the admin "Send digest now" button.
export async function sendSubscriberDigest(period: 'week' | 'month'): Promise<{ count: number; sent: boolean }> {
  const sb = createServiceClient();
  // adminEmail(), not a chain of fallbacks. This carries the full subscriber
  // list as a CSV, so where it lands matters more than for any other message
  // the store sends: the old fallback to RESEND_FROM_EMAIL would have mailed it
  // to orders@…, which nobody reads. adminEmail() returns null and reports the
  // misconfiguration instead, which is the rule everywhere else and was worth
  // having here most of all.
  const to = adminEmails();
  const now = new Date();
  const cutoff = new Date(now);
  if (period === 'week') cutoff.setUTCDate(cutoff.getUTCDate() - 7);
  else cutoff.setUTCMonth(cutoff.getUTCMonth() - 1);

  // 🔴 `select('*')`, not a named column list. This reads `source`, which
  // `2026_09_subscriber_source.sql` adds by hand — and naming a column that does
  // not exist yet makes PostgREST reject the whole query, which here means the
  // weekly digest silently stops arriving on any deployment where the SQL has
  // not been run. With `*` the column arrives or it does not.
  //
  // ⚠️ Paged, for the same reason as the Subscribers tab and the campaign
  // sender: Supabase caps a select at 1000 rows in silence. Rare here, since
  // this window is one week — but a bulk import lands ~1,200 rows inside it at
  // once, and ordered newest-first the cap would drop the OLDEST 200, which
  // are real signups rather than the imported rows this then filters out.
  const { rows: window } = await fetchAllRows<{ email: string; subscribed_at: string; source?: string }>(
    (from, to) => sb.from('subscribers')
      .select('*', { count: 'exact' }).gte('subscribed_at', cutoff.toISOString())
      .order('subscribed_at', { ascending: false }).range(from, to),
  );
  const { count: total } = await sb.from('subscribers').select('id', { count: 'exact', head: true });
  // 🔴 An IMPORTED address is NOT a new signup, and this subject line is read
  // as a growth number. A 1,193-address paste would otherwise arrive as "1,193
  // new weekly signups" with a 1,193-row CSV attached, describing an event that
  // never happened — and it would do it on the digest immediately after the
  // import, which is the one most likely to be read closely.
  // ⚠️ `!== 'import'`, not `=== 'signup'`: before the migration no row carries a
  // source at all, and treating those as imports would empty the digest of the
  // real signups the list already has.
  const rows = window.filter(r => r.source !== 'import');
  const label = period === 'week' ? 'weekly' : 'monthly';
  const list = rows.length
    ? `<table style="width:100%;border-collapse:collapse">${rows.map(r =>
        `<tr><td style="padding:6px 0;border-bottom:1px solid #eee;color:#111">${r.email}</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right;color:#6b7280;font-size:13px">${new Date(r.subscribed_at).toLocaleDateString('en-CA')}</td></tr>`).join('')}</table>`
    : '<p style="color:#6b7280">No new signups this period.</p>';
  const csv = 'email,subscribed_at\n' + rows.map(r => `${r.email},${r.subscribed_at}`).join('\n');

  // `.length`, not truthiness — adminEmails() returns an array and `[]` is
  // truthy, so a bare `if (to)` would hand Resend an empty recipient list and
  // report a send that never happened.
  if (to.length) {
    await sendEmail(
      to,
      `New newsletter signups: ${label} (${rows.length})`,
      emailWrapper(`
        <h2 style="margin:0 0 6px;font-size:20px;color:#111">${rows.length} new ${label} signup${rows.length === 1 ? '' : 's'}</h2>
        <p style="margin:0 0 18px;color:#6b7280">7OHYEA newsletter · total list size: ${total ?? '—'}</p>
        ${list}
        <p style="margin:18px 0 0;color:#9ca3af;font-size:13px">${rows.length ? 'CSV attached. Import straight into your mailing list.' : ''}</p>
      `),
      rows.length ? [{ filename: `subscribers-${label}-${now.toISOString().slice(0, 10)}.csv`, content: Buffer.from(csv).toString('base64') }] : undefined, { kind: 'admin_digest' });
  }
  return { count: rows.length, sent: !!to };
}
