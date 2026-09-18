import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper } from '@/lib/email';
import { getLoyaltyConfig, getAccountActivity } from '@/lib/loyalty';

// Win-back: remind customers who have a points balance but haven't been active
// in a while that they've got money waiting. Sent at most once every 45 days per
// account, and only above a small value floor so it's worth the send.
// Vercel Cron hits this weekly (see vercel.json).

const INACTIVE_MS = 60 * 24 * 60 * 60 * 1000;  // no activity for 60 days
const COOLDOWN_MS = 45 * 24 * 60 * 60 * 1000;  // don't re-nudge within 45 days
const MIN_VALUE   = 5;                          // only if points are worth >= $5
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  // Fails CLOSED: a missing CRON_SECRET denies. This used to allow, which
  // left the route open to anyone with the URL.
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.loyalty-winback');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const sb = createServiceClient();
  const cfg = await getLoyaltyConfig(sb);
  if (!cfg.enabled) return NextResponse.json({ ok: true, skipped: 'loyalty disabled' });

  const now = Date.now();
  const accounts = await getAccountActivity(sb);
  let sent = 0, failed = 0, skipped = 0;

  for (const [userId, { balance, lastActivity }] of accounts) {
    const value = balance * cfg.redeemRate;
    if (balance <= 0 || value < MIN_VALUE) continue;
    if (now - lastActivity < INACTIVE_MS) continue; // still recently active

    // Respect the per-account cooldown.
    const { data: prior } = await sb.from('loyalty_notices')
      .select('sent_at').eq('user_id', userId).eq('kind', 'winback').maybeSingle();
    if (prior?.sent_at && now - new Date(prior.sent_at).getTime() < COOLDOWN_MS) continue;

    const email = await emailFor(sb, userId);
    if (!email) { skipped++; continue; }

    const ok = await sendEmail(email, `You have $${value.toFixed(2)} in 7OHYEA points waiting`, emailWrapper(`
      <h2 style="margin:0 0 12px;font-size:20px;color:#111">Your points are waiting</h2>
      <p style="margin:0 0 16px;color:#374151;line-height:1.6">You've got <strong>${balance} loyalty point${balance === 1 ? '' : 's'}</strong> in your account, that's <strong>$${value.toFixed(2)}</strong> off your next order. Redeem them at checkout whenever you're ready.</p>
      <p style="margin:0"><a href="${process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.ca'}/shop" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px">Shop &amp; redeem →</a></p>
    `),
      undefined, { kind: 'loyalty_winback' });

    // Only start the cooldown once the mail is actually away. Writing it
    // regardless would burn the 45-day window on a send that never happened, so
    // an address we couldn't resolve or a Resend blip meant the customer was
    // never nudged at all. Unsent accounts are simply retried next week.
    if (!ok) { failed++; continue; }

    await sb.from('loyalty_notices').upsert(
      { user_id: userId, kind: 'winback', marker: null, sent_at: new Date().toISOString() },
      { onConflict: 'user_id,kind' },
    );
    sent++;
  }

  return NextResponse.json({ ok: true, accounts: accounts.size, sent, failed, skipped });
}

async function emailFor(sb: ReturnType<typeof createServiceClient>, userId: string): Promise<string | null> {
  try {
    const { data } = await sb.auth.admin.getUserById(userId);
    return data?.user?.email ?? null;
  } catch {
    return null;
  }
}
