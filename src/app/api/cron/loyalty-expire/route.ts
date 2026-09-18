import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper } from '@/lib/email';
import { getLoyaltyConfig, getAccountActivity } from '@/lib/loyalty';

// Points expire after 12 months of account inactivity (no orders, no earning or
// redeeming). A warning goes out ~30 days before. Active customers never lose
// points — only dormant balances are cleared, capping the long-term liability.
// Vercel Cron hits this daily (see vercel.json).

const EXPIRE_MS = 365 * 24 * 60 * 60 * 1000;   // 12 months of inactivity
const WARN_MS   = 30 * 24 * 60 * 60 * 1000;    // warn 30 days before expiry
export const dynamic = 'force-dynamic';

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });

export async function GET(req: NextRequest) {
  // Fails CLOSED: a missing CRON_SECRET denies. This used to allow, which
  // left the route open to anyone with the URL.
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.loyalty-expire');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const sb = createServiceClient();
  const cfg = await getLoyaltyConfig(sb);
  if (!cfg.enabled) return NextResponse.json({ ok: true, skipped: 'loyalty disabled' });

  const now = Date.now();
  const accounts = await getAccountActivity(sb);
  let expired = 0, warned = 0, warnFailed = 0;

  for (const [userId, { balance, lastActivity }] of accounts) {
    if (balance <= 0) continue;
    const expiresAt = lastActivity + EXPIRE_MS;

    if (now >= expiresAt) {
      // Expire the whole balance with a single reversing ledger row.
      const ref = `expire:${new Date(lastActivity).toISOString().slice(0, 10)}`;
      const { error } = await sb.from('loyalty_points').upsert(
        { user_id: userId, type: 'expire', ref, points: -balance },
        { onConflict: 'user_id,ref', ignoreDuplicates: true },
      );
      if (error) continue;
      // Clear any warning marker so a future cycle can warn again.
      await sb.from('loyalty_notices').delete().eq('user_id', userId).eq('kind', 'expiry_warn');

      // This mail only reports an expiry that already happened, so unlike the
      // warning it must not gate the ledger write — the balance is correctly
      // cleared either way. It also can't be retried (the ledger row is
      // idempotent and the balance is now 0), so log a failure to make the
      // at-most-once delivery visible rather than silent.
      const email = await emailFor(sb, userId);
      if (email) {
        const ok = await sendEmail(email, 'Your 7OHYEA loyalty points have expired', emailWrapper(`
          <h2 style="margin:0 0 12px;font-size:20px;color:#111">Your points have expired</h2>
          <p style="margin:0 0 16px;color:#374151;line-height:1.6">Your account was inactive for 12 months, so your ${balance} loyalty point${balance === 1 ? '' : 's'} have now expired. No worries, you'll start earning again the moment you place your next order.</p>
          <p style="margin:0"><a href="${process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.ca'}/shop" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px">Start earning again →</a></p>
        `),
      undefined, { kind: 'loyalty_expired' });
        if (!ok) console.error(`[loyalty-expire] expiry notice not delivered to user ${userId} (${balance} points cleared)`);
      } else {
        console.error(`[loyalty-expire] no email on file for user ${userId} (${balance} points cleared)`);
      }
      expired++;
      continue;
    }

    if (expiresAt - now <= WARN_MS) {
      // Warn once per expiry cycle (marker = the expiry date being warned about).
      const marker = new Date(expiresAt).toISOString().slice(0, 10);
      const { data: prior } = await sb.from('loyalty_notices')
        .select('marker').eq('user_id', userId).eq('kind', 'expiry_warn').maybeSingle();
      if (prior?.marker === marker) continue; // already warned for this cycle

      const email = await emailFor(sb, userId);
      if (!email) continue;

      const value = (balance * cfg.redeemRate).toFixed(2);
      const ok = await sendEmail(email, `Your ${balance} 7OHYEA points expire soon`, emailWrapper(`
        <h2 style="margin:0 0 12px;font-size:20px;color:#111">Don't lose your points</h2>
        <p style="margin:0 0 16px;color:#374151;line-height:1.6">You have <strong>${balance} loyalty point${balance === 1 ? '' : 's'}</strong>, worth <strong>$${value}</strong> off, and they'll expire on <strong>${fmtDate(expiresAt)}</strong> unless you place an order before then. Any order keeps them (and the clock resets).</p>
        <p style="margin:0"><a href="${process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.ca'}/shop" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px">Use my points →</a></p>
      `),
      undefined, { kind: 'loyalty_expiring' });

      // Record the warning only once it's actually sent. The marker is what
      // suppresses re-warning for this expiry cycle, so writing it on a failed
      // send would cost the customer their only heads-up before the balance is
      // cleared. This cron runs daily, so a failure just retries tomorrow —
      // while there's still time left before expiresAt.
      if (!ok) { warnFailed++; continue; }

      await sb.from('loyalty_notices').upsert(
        { user_id: userId, kind: 'expiry_warn', marker, sent_at: new Date().toISOString() },
        { onConflict: 'user_id,kind' },
      );
      warned++;
    }
  }

  return NextResponse.json({ ok: true, accounts: accounts.size, expired, warned, warnFailed });
}

async function emailFor(sb: ReturnType<typeof createServiceClient>, userId: string): Promise<string | null> {
  try {
    const { data } = await sb.auth.admin.getUserById(userId);
    return data?.user?.email ?? null;
  } catch {
    return null;
  }
}
