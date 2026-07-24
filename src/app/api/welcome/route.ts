import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail } from '@/lib/email';
import { renderEmail } from '@/lib/emailTemplates';

// Sends a branded welcome email (via Resend) right after a customer registers.
// Called from the register page with the user id returned by signUp. We verify
// that id against Supabase Auth and only send if it's a genuine account created
// in the last few minutes — so this endpoint can't be used to send mail to
// arbitrary addresses (the id is an unguessable UUID).
export async function POST(req: NextRequest) {
  const { userId, name } = await req.json().catch(() => ({}));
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

    const firstName =
      (typeof name === 'string' && name.trim().split(/\s+/)[0]) ||
      (user.user_metadata?.full_name as string | undefined)?.split(/\s+/)[0] ||
      'there';
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.com';
    const { subject, html } = await renderEmail('welcome', { firstName, shopUrl: `${siteUrl}/shop` });
    await sendEmail(user.email, subject, html);
  } catch {
    // never block registration on a welcome email
  }

  return NextResponse.json({ ok: true });
}
