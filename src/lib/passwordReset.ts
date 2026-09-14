// The customer password-reset email — the copy and the redirect, kept apart
// from the route so both are testable without a database or a mail provider.
//
// ⚠️ Import-free beyond the brand token, because the redirect helper is the one
// value a test has to be able to assert on its own.

import { RED } from '@/config/brand';

export const RESET_SUBJECT = 'Reset your 7OHYEA password';

/**
 * How long a recovery link lasts, as told to the customer.
 *
 * 🔴 **This MIRRORS a Supabase dashboard setting that nothing here can read**
 * — Authentication → Providers → Email → "Email OTP Expiration". No test can
 * check the two agree, so the only thing keeping them honest is changing this
 * line in the same sitting as the dashboard. It was `1 hour` until the owner
 * raised the setting to 24 on 2026-09-14, and the member-invite email went out
 * that day still promising an hour.
 *
 * ⚠️ **One constant for BOTH emails.** The reset and the Wix member invite send
 * the same kind of link and had the duration written out separately; they had
 * already drifted by the time anyone looked. If this is ever wrong again it
 * should be wrong in one place.
 *
 * 🔑 Erring LONG is the harmful direction: a customer told 24 hours who finds a
 * dead link at hour two concludes the site is broken. Told an hour when they
 * have a day, they simply hurry. If the dashboard value is ever uncertain,
 * under-promise here.
 */
export const RESET_EXPIRY_TEXT = '24 hours';

/**
 * Where the recovery link lands.
 *
 * 🔴 **Built from configuration, never from the request.** This value is handed
 * to `generateLink`, and whatever it names receives a **working recovery token**
 * in the URL fragment. Taking it from the request body — or from the Origin
 * header, which is equally attacker-controlled on a public endpoint — would let
 * anyone have a live token for someone else's account mailed to a page they
 * control. That is account takeover with no credential at all.
 *
 * ⚠️ It must also be on Supabase's redirect allow-list (Authentication → URL
 * Configuration). A URL that is not on it is not an error: Supabase silently
 * substitutes the project's Site URL, so the customer lands on the homepage
 * already signed in and never sees the password form.
 */
export function resetRedirectTo(): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.ca').replace(/\/+$/, '');
  return `${base}/account/reset-password`;
}

/**
 * The email body. Wrapped by `emailWrapper()` at the call site, which is what
 * carries the logo header and the CASL mailing address.
 *
 * 🔑 **The link is rendered TWICE — as a button and as plain text.** Some
 * clients strip the href off a styled anchor, and a reset email whose only link
 * is dead leaves the customer no way back into their account at all; they cannot
 * even read the address out to type it. Same reasoning as the five Supabase Auth
 * templates in `supabase/email-templates/`.
 */
export function resetEmailHtml(link: string): string {
  return `
    <p style="margin:0 0 16px;font-size:15px;color:#111">Hi,</p>
    <p style="margin:0 0 20px;font-size:15px;color:#374151;line-height:1.6">
      Someone asked to reset the password on your 7OHYEA account. Tap the button
      below to choose a new one.
    </p>
    <p style="margin:0 0 22px">
      <a href="${link}" style="display:inline-block;background:${RED};color:#fff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:8px;font-size:15px">Choose a new password</a>
    </p>
    <p style="margin:0 0 8px;font-size:13px;color:#6b7280">
      If the button does not work, copy this address into your browser:
    </p>
    <p style="margin:0 0 24px;font-size:12px;color:#374151;word-break:break-all;font-family:ui-monospace,Menlo,Consolas,monospace">${link}</p>
    <p style="margin:0;font-size:13px;color:#6b7280;line-height:1.6">
      This link expires in ${RESET_EXPIRY_TEXT} and can be used once.
      <strong style="color:#374151">If you didn't ask for this, you can ignore this email</strong> —
      your password stays as it is.
    </p>
  `;
}
