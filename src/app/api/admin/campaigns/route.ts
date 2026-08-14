import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { sendEmail, emailWrapper, signUnsubscribeToken, businessAddress } from '@/lib/email';

const MAX_RECIPIENTS = 2000;

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'campaigns')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  let campaigns: unknown[] = [];
  try {
    const { data } = await sb.from('campaigns').select('*').order('created_at', { ascending: false }).limit(50);
    campaigns = data || [];
  } catch { campaigns = []; }
  let subscriberCount = 0;
  try {
    const { count } = await sb.from('subscribers').select('*', { count: 'exact', head: true });
    subscriberCount = count || 0;
  } catch { subscriberCount = 0; }
  return NextResponse.json({ campaigns, subscriberCount });
}

export async function POST(req: NextRequest) {
  if (!requirePerm(req, 'campaigns')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { subject, body, discountCode } = await req.json().catch(() => ({}));
  if (!subject || !body) return NextResponse.json({ error: 'Subject and body are required' }, { status: 400 });

  // CASL: a commercial message needs a real mailing address, and a campaign is
  // the one send that is unambiguously commercial and unambiguously bulk. This
  // refuses rather than sending a non-compliant blast, because a campaign
  // reaches every subscriber at once and cannot be recalled.
  if (!businessAddress()) {
    return NextResponse.json({
      error: 'Set BUSINESS_ADDRESS in the hosting environment (and redeploy) before sending a campaign. '
        + 'Canadian anti-spam law requires a physical mailing address in the footer of commercial email, '
        + 'and this send cannot be taken back.',
    }, { status: 400 });
  }

  const sb = createServiceClient();
  const { data: subs } = await sb.from('subscribers').select('email');
  const emails = Array.from(new Set((subs || []).map((s) => (s.email as string || '').trim().toLowerCase()).filter(Boolean))).slice(0, MAX_RECIPIENTS);
  if (emails.length === 0) return NextResponse.json({ error: 'No subscribers to send to' }, { status: 400 });

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || '';
  const codeBlock = discountCode
    ? `<div style="margin:22px 0;padding:16px 20px;background:#fdf1f2;border:1px dashed #da2a29;border-radius:10px;text-align:center">
         <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#6b7280;margin-bottom:4px">Use code</div>
         <div style="font-size:22px;font-weight:800;color:#da2a29;font-family:ui-monospace,monospace">${String(discountCode).toUpperCase()}</div>
       </div>`
    : '';

  let sent = 0;
  for (const to of emails) {
    const unsub = `${siteUrl}/api/unsubscribe?e=${encodeURIComponent(to)}&t=${signUnsubscribeToken(to)}`;
    const html = emailWrapper(`
      ${body}
      ${codeBlock}
      <p style="margin:22px 0 0;font-size:11.5px;color:#9ca3af;line-height:1.5">
        You're receiving this because you subscribed to 7OHYEA updates.
        <a href="${unsub}" style="color:#9ca3af;text-decoration:underline">Unsubscribe</a>. For laboratory and research use only.
      </p>`);
    try { await sendEmail(to, subject, html); sent++; } catch { /* skip failures */ }
  }

  try {
    await sb.from('campaigns').insert({
      subject, body, discount_code: discountCode || null,
      recipient_count: emails.length, sent_count: sent,
      status: 'sent', sent_at: new Date().toISOString(),
    });
  } catch { /* history is best-effort */ }

  return NextResponse.json({ ok: true, recipientCount: emails.length, sent });
}
