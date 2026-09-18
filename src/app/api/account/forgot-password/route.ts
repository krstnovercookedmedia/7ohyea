import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail } from '@/lib/email';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { reportError } from '@/lib/report';
import { resetRedirectTo, RESET_EXPIRY_TEXT } from '@/lib/passwordReset';
import { renderEmail } from '@/lib/emailTemplates';

/**
 * Customer password reset — sent by US, through Resend.
 *
 * 🔴 **WHY THIS ROUTE EXISTS AT ALL.** `supabase.auth.resetPasswordForEmail()`
 * asks **Supabase** to send the mail, not us. Supabase's built-in SMTP is
 * documented as development-only and is rate limited to a couple of messages an
 * hour, so on a live store it delivers to the first person who asks and nobody
 * after. Reported 2026-09-14: *"doesn't look like the password reset is working
 * for anyone, no one is getting the email"* — which is exactly that shape, and
 * it locks real customers out of accounts they already have.
 *
 * Verifying the Resend domain did NOT fix it and never could: every other email
 * this store sends goes through Resend, and this one alone went through
 * Supabase. The documented remedy is custom SMTP in the Supabase dashboard;
 * that was attempted on 2026-08-31 and blocked by the dashboard itself, and it
 * is a setting nobody here can apply or verify from the sandbox.
 *
 * So the dependency is removed instead. `generateLink` mints exactly the same
 * recovery link Supabase would have mailed, and we put it in an email we
 * control — the same path the ADMIN reset has always used, and the same
 * `sendEmail` every order confirmation goes through.
 *
 * 🔑 **The landing page needs no change.** `generateLink` returns the same
 * `/auth/v1/verify?token=…&type=recovery&redirect_to=…` URL, so following it
 * still lands on `/account/reset-password` with the tokens in the fragment and
 * still fires `PASSWORD_RECOVERY`. This swaps the *postman*, not the mechanism.
 */
export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.passwordReset);
  if (limited) return limited;

  const body = await req.json().catch(() => ({}));
  const email = String((body as { email?: unknown }).email ?? '').trim().toLowerCase();

  // 🔴 EVERY path below answers the same thing. A response that differed when
  // the address has no account turns this form into a way to test which of your
  // customers shop here — and for this store that discloses drug purchases. The
  // page already says "if that address has an account"; the route has to make
  // that true rather than merely say it.
  const ok = () => NextResponse.json({ ok: true });

  if (!email || !email.includes('@')) return ok();

  const sb = createServiceClient();

  let link = '';
  try {
    const { data, error } = await sb.auth.admin.generateLink({
      type: 'recovery',
      email,
      // 🔴 SERVER-CONTROLLED, never from the request body. A caller-supplied
      // redirect here would mail a working recovery token to a page an attacker
      // chose — account takeover from an unauthenticated endpoint. That is also
      // why it is not read off the Origin header.
      options: { redirectTo: resetRedirectTo() },
    });

    if (error) {
      // 🔑 "User not found" is the ordinary case for a mistyped address, not a
      // fault: reporting it would fill error_log with other people's typos and
      // bury the configuration failure this reporting exists to surface.
      const msg = String(error.message || '');
      if (!/not found|no user|does not exist/i.test(msg)) {
        void reportError('auth.reset.generate', msg, { detail: { status: error.status } });
      }
      return ok();
    }
    link = String(data?.properties?.action_link || '');
  } catch (e) {
    void reportError('auth.reset.generate', e);
    return ok();
  }

  if (!link) {
    void reportError('auth.reset.generate', 'generateLink returned no action_link');
    return ok();
  }

  // ⚠️ `sendEmail` returns FALSE rather than throwing — the shape this repo
  // keeps getting wrong (/api/contact, /api/subscribe, the campaign sender).
  // A swallowed false here is the whole original bug in a new place: the
  // customer is told to check their inbox and nothing was ever sent.
  // Through the admin-editable template, like every other customer email —
  // `/admin` → Emails → Password reset. `renderEmail` falls back to the default
  // in `emailTemplates.ts` if nothing is saved or the table cannot be read.
  const mail = await renderEmail('password_reset', { link, expiry: RESET_EXPIRY_TEXT });
  const sent = await sendEmail(email, mail.subject, mail.html, undefined, { kind: 'password_reset' });
  if (!sent) {
    // Deliberately without the address. It records that RESET MAIL is failing,
    // which is a fact about the store's configuration, and putting a customer's
    // email in error_log to describe a fault that is not about them is not a
    // trade worth making.
    void reportError('auth.reset.send', 'Resend refused the password reset email');
  }

  return ok();
}
