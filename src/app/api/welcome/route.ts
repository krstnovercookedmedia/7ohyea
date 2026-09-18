import { NextRequest, NextResponse } from 'next/server';
import { parseBody, welcomeSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail } from '@/lib/email';
import { renderEmail } from '@/lib/emailTemplates';
import { awardSignupBonus, getLoyaltyConfig } from '@/lib/loyalty';

// Sends a branded welcome email (via Resend) right after a customer registers.
// Called from the register page with the user id returned by signUp. We verify
// that id against Supabase Auth and only send if it's a genuine account created
// in the last few minutes — so this endpoint can't be used to send mail to
// arbitrary addresses (the id is an unguessable UUID).
export async function POST(req: NextRequest) {
  const parsed = await parseBody(req, welcomeSchema);
  if (!parsed.ok) return parsed.response;
  const { userId, name } = parsed.data;
  if (!userId || typeof userId !== 'string') {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  try {
    const sb = createServiceClient();
    const { data, error } = await sb.auth.admin.getUserById(userId);
    const user = data?.user;
    if (error || !user?.email) return NextResponse.json({ ok: true }); // no-op, never leak

    // Only for accounts created in the last 10 minutes (just-registered).
    const ageMs = Date.now() - new Date(user.created_at).getTime();
    if (ageMs > 10 * 60 * 1000) return NextResponse.json({ ok: true });

    // One-time loyalty signup bonus (idempotent — safe if this fires twice).
    let bonusBlock = '';
    try {
      const cfg = await getLoyaltyConfig(sb);
      if (cfg.enabled && cfg.signupBonus > 0) {
        await awardSignupBonus(sb, user.id);
        bonusBlock = `<div style="background:#f4f2f3;border-radius:8px;padding:14px 18px;margin:0 0 20px">
          <p style="margin:0;font-size:14px;color:#df413f;font-weight:700">${cfg.signupBonus} loyalty points added to your account</p>
          <p style="margin:4px 0 0;font-size:13px;color:#374151">Worth <strong>$${(cfg.signupBonus * cfg.redeemRate).toFixed(2)}</strong> off your first order, and they're applied automatically at checkout.</p>
        </div>`;
      }
    } catch (e) { console.error('signup bonus error:', e); }

    const firstName =
      (typeof name === 'string' && name.trim().split(/\s+/)[0]) ||
      (user.user_metadata?.full_name as string | undefined)?.split(/\s+/)[0] ||
      'there';
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.ca';
    const { subject, html } = await renderEmail('welcome', { firstName, shopUrl: `${siteUrl}/shop` });
    const finalHtml = bonusBlock && html.includes('</body>')
      ? html.replace('</body>', `${bonusBlock}</body>`)
      : html + bonusBlock;
    await sendEmail(user.email, subject, finalHtml, undefined, { kind: 'welcome' });
  } catch {
    // never block registration on a welcome email
  }

  return NextResponse.json({ ok: true });
}
