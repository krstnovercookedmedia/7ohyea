import { NextRequest, NextResponse } from 'next/server';
import { createResetToken, clientIp, checkRateLimit } from '@/lib/admin-auth';
import { createServiceClient } from '@/lib/supabase';
import { splitAddresses } from '@/lib/email';

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  // Max 3 reset emails per hour, per IP.
  const limit = await checkRateLimit(createServiceClient(), `reset-ip:${ip}`, 3, 60 * 60 * 1000, 60 * 60 * 1000);
  if (limit.blocked) {
    return NextResponse.json({ ok: true }); // silent to avoid enumeration
  }
  const { email } = await req.json().catch(() => ({}));
  // ⚠️ ADMIN_EMAIL may hold SEVERAL addresses. Any of them may request a reset —
  // the owner and the agency both need a way back into /admin without going
  // through each other.
  const admins = splitAddresses(process.env.ADMIN_EMAIL);

  if (!admins.length) return NextResponse.json({ error: 'ADMIN_EMAIL not configured' }, { status: 500 });
  // 🔴 The link goes to the address that ASKED, not to every admin. Mailing a
  // working sign-in link to people who did not request it is both noise and a
  // small escalation: a reset requested from one inbox should not hand admin
  // access to another. `match` is the configured spelling rather than whatever
  // casing was typed, so the token is signed against the canonical value.
  const match = admins.find(a => a.toLowerCase() === String(email || '').trim().toLowerCase());
  if (!match) {
    // Always return ok to avoid email enumeration
    return NextResponse.json({ ok: true });
  }
  const adminEmail = match;

  const token = createResetToken(adminEmail);
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.ca';
  const link = `${base}/admin/reset?token=${encodeURIComponent(token)}`;

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Email not configured' }, { status: 500 });

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
      to: adminEmail,
      subject: '7OHYEA Admin — Password reset link',
      html: `
        <p>Hi,</p>
        <p>You requested a password reset for the 7OHYEA admin panel.</p>
        <p><a href="${link}" style="background:#0f6e47;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block;font-weight:600;">Sign in to admin</a></p>
        <p style="color:#999;font-size:13px">This link expires in 1 hour. If you didn't request this, ignore this email.</p>
      `,
    }),
  }).catch(() => {});

  return NextResponse.json({ ok: true });
}
