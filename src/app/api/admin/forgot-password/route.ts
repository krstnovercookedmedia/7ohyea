import { NextRequest, NextResponse } from 'next/server';
import { createResetToken } from '@/lib/admin-auth';

// Simple per-IP rate limit: max 3 reset emails per hour
const resetAttempts = new Map<string, { count: number; firstAt: number }>();
function allowReset(ip: string): boolean {
  const now = Date.now();
  const entry = resetAttempts.get(ip);
  if (!entry || now - entry.firstAt > 60 * 60 * 1000) {
    resetAttempts.set(ip, { count: 1, firstAt: now });
    return true;
  }
  if (entry.count >= 3) return false;
  entry.count += 1;
  return true;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  if (!allowReset(ip)) {
    return NextResponse.json({ ok: true }); // silent to avoid enumeration
  }
  const { email } = await req.json().catch(() => ({}));
  const adminEmail = process.env.ADMIN_EMAIL;

  if (!adminEmail) return NextResponse.json({ error: 'ADMIN_EMAIL not configured' }, { status: 500 });
  if (!email || email.toLowerCase() !== adminEmail.toLowerCase()) {
    // Always return ok to avoid email enumeration
    return NextResponse.json({ ok: true });
  }

  const token = createResetToken(email);
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.com';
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
