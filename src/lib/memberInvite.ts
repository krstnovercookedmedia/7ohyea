// Pacing and batch size for the old-Wix-member migration.
//
// ⚠️ **The COPY is not here.** It lives in `DEFAULT_TEMPLATES.member_invite`
// (`emailTemplates.ts`) so the owner can edit it in /admin → Emails. This file
// briefly held a second copy; two sources for one email is the drift this
// codebase keeps getting bitten by.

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
