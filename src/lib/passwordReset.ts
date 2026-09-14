// Where a password-recovery link lands, and how long it lasts.
//
// ⚠️ **The COPY is not here.** It lives in `DEFAULT_TEMPLATES.password_reset`
// (`emailTemplates.ts`) so the owner can edit it in /admin → Emails like every
// other customer email. This file briefly held a second copy of it; two sources
// for one email is the drift this codebase keeps getting bitten by, so the
// moment the template existed the copy here had to go.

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
