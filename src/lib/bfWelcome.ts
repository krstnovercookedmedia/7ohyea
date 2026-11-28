// Black Friday 2026: the signup welcome email carries a code, for one week only.
//
// 🔴 A DELIBERATE, TIME-BOXED EXCEPTION to the standing rule "no discounts,
// codes or offers for signing up" (owner, 2026-11-28: "The rule can be negated
// this one time: someone that hits subscribe for the next week gets a welcome
// email with BF15 for Black Friday sale, 15 percent off store wide"). Outside
// the window below the welcome email is exactly the normal one again, with no
// code — nothing to remember to switch off.
//
// 🔴 The code is only put in the email if the `discount_codes` row is LIVE
// (active, started, not expired, not used up). Emailing a code that checkout
// then refuses is worse than no code. If the row is missing the normal welcome
// goes out and `subscribe.bf15.unavailable` alerts, so the owner can create it.
//
// ⚠️ The BF15 row must be created in /admin → Promotions: 15% off, whole
// order, and LOGIN NOT REQUIRED — a code defaults to sign-in required
// (coupons.ts), which would refuse every guest checkout.
//
// Import-free and clock-free: `now` is a parameter.

export const BF_WELCOME = {
  code: 'BF15',
  percent: 15,
  /** From the owner's go-ahead (Nov 28) through the end of Friday Dec 5, Pacific. */
  startsAt: '2026-11-28T00:00:00-08:00',
  endsAt: '2026-12-06T00:00:00-08:00',
  endsLabel: 'December 5',
} as const;

export function bfWelcomeWindowOpen(now: number): boolean {
  return now >= Date.parse(BF_WELCOME.startsAt) && now < Date.parse(BF_WELCOME.endsAt);
}

export const BF_SUBJECT = "You're on the 7OHYEA list: 15% off for Black Friday";

/** Whether a discount_codes row can actually be redeemed right now. */
export function codeRowLive(
  row: { active?: boolean | null; starts_at?: string | null; expires_at?: string | null; max_uses?: number | null; uses_count?: number | null } | null | undefined,
  now: number,
): boolean {
  if (!row || !row.active) return false;
  if (row.starts_at && Date.parse(row.starts_at) > now) return false;
  if (row.expires_at && Date.parse(row.expires_at) < now) return false;
  if (row.max_uses != null && (row.uses_count ?? 0) >= row.max_uses) return false;
  return true;
}

/** The block put at the top of the welcome email while the offer runs. */
export function bfWelcomeBlock(): string {
  return `
      <div style="margin:0 0 22px;padding:16px 18px;border:2px dashed #df413f;border-radius:10px;text-align:center">
        <p style="margin:0 0 6px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#df413f;font-weight:700">Black Friday</p>
        <p style="margin:0 0 8px;font-size:16px;line-height:1.5;color:#111827">Thanks for joining. Here's <strong>${BF_WELCOME.percent}% off</strong> everything in the shop:</p>
        <p style="margin:0 0 8px;font-size:26px;font-weight:800;letter-spacing:0.08em;color:#111827;font-family:ui-monospace,Menlo,Consolas,monospace">${BF_WELCOME.code}</p>
        <p style="margin:0;font-size:13px;color:#6b7280">Create a free account (or sign in) at checkout, then enter it. One use per customer. Valid through ${BF_WELCOME.endsLabel}.</p>
      </div>`;
}

/** Put the block at the top of a welcome body. */
export function withBfBlock(body: string): string {
  return bfWelcomeBlock() + body;
}
