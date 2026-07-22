import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper } from '@/lib/email';

// Automated newsletter-signup digest.
// Runs daily (Vercel cron); emails the team the NEW signups every Monday
// (weekly) and on the 1st of the month (monthly), with a CSV to import.
// Manual test: /api/cron/subscriber-digest?period=week&key=<CRON_SECRET>
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization');
  const key = req.nextUrl.searchParams.get('key');
  if (secret && auth !== `Bearer ${secret}` && key !== secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = new Date();
  const forced = req.nextUrl.searchParams.get('period'); // 'week' | 'month' for manual runs
  const jobs: ('week' | 'month')[] = [];
  if (forced === 'week' || forced === 'month') jobs.push(forced);
  else {
    if (now.getUTCDay() === 1) jobs.push('week');   // Monday
    if (now.getUTCDate() === 1) jobs.push('month');  // 1st of month
  }
  if (!jobs.length) return NextResponse.json({ ok: true, skipped: 'not a scheduled day' });

  const sb = createServiceClient();
  const to = process.env.ADMIN_EMAIL || process.env.RESEND_FROM_EMAIL || '';
  if (!to) return NextResponse.json({ error: 'No recipient configured' }, { status: 500 });

  const results: { period: string; new: number }[] = [];
  for (const period of jobs) {
    const cutoff = new Date(now);
    if (period === 'week') cutoff.setUTCDate(cutoff.getUTCDate() - 7);
    else cutoff.setUTCMonth(cutoff.getUTCMonth() - 1);

    const { data } = await sb.from('subscribers')
      .select('email, subscribed_at').gte('subscribed_at', cutoff.toISOString())
      .order('subscribed_at', { ascending: false });
    const { count: total } = await sb.from('subscribers').select('id', { count: 'exact', head: true });

    const rows = data || [];
    const label = period === 'week' ? 'weekly' : 'monthly';
    const list = rows.length
      ? `<table style="width:100%;border-collapse:collapse">${rows.map(r =>
          `<tr><td style="padding:6px 0;border-bottom:1px solid #eee;color:#111">${r.email}</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right;color:#6b7280;font-size:13px">${new Date(r.subscribed_at).toLocaleDateString('en-CA')}</td></tr>`).join('')}</table>`
      : '<p style="color:#6b7280">No new signups this period.</p>';
    const csv = 'email,subscribed_at\n' + rows.map(r => `${r.email},${r.subscribed_at}`).join('\n');

    await sendEmail(
      to,
      `New newsletter signups — ${label} (${rows.length})`,
      emailWrapper(`
        <h2 style="margin:0 0 6px;font-size:20px;color:#111">${rows.length} new ${label} signup${rows.length === 1 ? '' : 's'}</h2>
        <p style="margin:0 0 18px;color:#6b7280">7OHYEA newsletter · total list size: ${total ?? '—'}</p>
        ${list}
        <p style="margin:18px 0 0;color:#9ca3af;font-size:13px">${rows.length ? 'CSV attached — import straight into your mailing list.' : ''}</p>
      `),
      rows.length ? [{ filename: `subscribers-${label}-${now.toISOString().slice(0, 10)}.csv`, content: Buffer.from(csv).toString('base64') }] : undefined,
    );
    results.push({ period, new: rows.length });
  }

  return NextResponse.json({ ok: true, sent: results });
}
