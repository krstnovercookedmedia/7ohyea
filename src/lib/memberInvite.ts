// The email that tells an old Wix member their account has moved.
//
// Kept apart from the route so the copy is testable without a mail provider,
// and import-free beyond the brand token — `/admin` is a client component and
// renders the preview of this.

import { RED } from '@/config/brand';
import { RESET_EXPIRY_TEXT } from './passwordReset';

export const MEMBER_INVITE_SUBJECT = 'Your 7OHYEA account has moved — set a password';

/** How many addresses one request may carry. See the route's `maxDuration`. */
export const MIGRATE_CHUNK = 20;

/**
 * Pause between sends.
 *
 * Resend's default is 2 requests a second; over it sends are refused, and a
 * refusal here is indistinguishable from a bad address — so an unpaced run
 * makes its own failure count meaningless. Same reasoning and same figure as
 * the campaign sender.
 */
export const MIGRATE_SEND_GAP_MS = 550;

/**
 * 🔴 **It says the account MOVED. It is not a password reset.**
 *
 * An unexpected "reset your password" from a store somebody has not seen since
 * it was rebuilt reads as phishing — and it would also be false, since nothing
 * of theirs is being reset. The first line has to explain why they are hearing
 * from us at all, or the rest of the email has no standing.
 *
 * 🔑 **The link is rendered TWICE — a button and a plain address.** Some clients
 * strip the href off a styled anchor, and this is the one email where a dead
 * link leaves the recipient with no way forward at all: they cannot even read
 * the address out to type it.
 *
 * ⚠️ **It names the way back when the link has expired.** The duration comes
 * from `RESET_EXPIRY_TEXT`, shared with the ordinary reset email — it mirrors a
 * Supabase dashboard setting nothing here can read, and the two had already
 * drifted once. This email gets opened over days, so some recipients arrive
 * late whatever the setting says.
 * "Forgot password" genuinely works for them the moment the account exists —
 * which, by the time they are reading this, it does.
 */
export function memberInviteHtml(link: string): string {
  return `
    <p style="margin:0 0 16px;font-size:15px;color:#111">Hi,</p>
    <p style="margin:0 0 18px;font-size:15px;color:#374151;line-height:1.6">
      We have rebuilt the 7OHYEA store, and your account has moved across with
      it. The one thing that could not come with it is your password — those are
      stored scrambled and cannot be transferred — so you will need to set a new
      one before you can sign in.
    </p>
    <p style="margin:0 0 22px">
      <a href="${link}" style="display:inline-block;background:${RED};color:#fff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:8px;font-size:15px">Set your password</a>
    </p>
    <p style="margin:0 0 8px;font-size:13px;color:#6b7280">
      If the button does not work, copy this address into your browser:
    </p>
    <p style="margin:0 0 22px;font-size:12px;color:#374151;word-break:break-all;font-family:ui-monospace,Menlo,Consolas,monospace">${link}</p>
    <p style="margin:0;font-size:13px;color:#6b7280;line-height:1.6">
      <strong style="color:#374151">This link expires after ${RESET_EXPIRY_TEXT}.</strong>
      If it has, use <a href="https://7ohyea.ca/account/forgot-password" style="color:${RED}">Forgot password</a>
      on the site and we will send a fresh one — your account is there waiting either way.
    </p>
  `;
}
