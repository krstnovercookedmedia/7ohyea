import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper } from '@/lib/email';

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

    await sendEmail(
      user.email,
      'Welcome to 7OHYEA',
      emailWrapper(`
        <p style="margin:0 0 6px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#a4122b;font-weight:700">Welcome aboard</p>
        <h1 style="margin:0 0 12px;font-size:23px;color:#111">Welcome, ${firstName}</h1>
        <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#374151">
          Your 7OHYEA account is ready. Thanks for joining — here's what you can do from your account:
        </p>
        <table style="width:100%;border-collapse:collapse;margin:0 0 22px">
          <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">📦 &nbsp;Track your orders and shipping</td></tr>
          <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">🔁 &nbsp;Reorder your favourites in one tap</td></tr>
          <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">📍 &nbsp;Save addresses for faster checkout</td></tr>
          <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">✉️ &nbsp;Get new-batch alerts and member-only offers</td></tr>
        </table>
        <div style="text-align:center;margin:6px 0 4px">
          <a href="${siteUrl}/shop" style="display:inline-block;background:#a4122b;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:999px">Browse the catalog →</a>
        </div>
        <p style="margin:22px 0 0;font-size:12px;color:#9ca3af;line-height:1.5">
          Research-grade, lab-tested 7-hydroxymitragynine, shipped from beautiful BC. Products are for laboratory and research use only — not for human consumption. Questions? Just reply to this email.
        </p>
      `),
    );
  } catch {
    // never block registration on a welcome email
  }

  return NextResponse.json({ ok: true });
}
