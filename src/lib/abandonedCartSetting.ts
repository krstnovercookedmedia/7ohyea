// The on/off switch for the "you left something in your cart" email.
//
// Client, 2026-09-30: *"Add a function where we can turn off the 'you left
// something in your cart' email"*. Set in /admin → Emails, on that email's own
// card, and read by /api/cron/abandoned-cart before it sends anything.
//
// 🔴 **A `site_content` row, NOT a migration and NOT an env var.** An env var
// needs a redeploy, which puts a marketing decision behind a developer; a new
// column needs a hand-applied migration, and a switch that silently does
// nothing until somebody remembers one is reported as broken. `site_content`
// already exists and is key/value.
// ⚠️ It is written ONLY through this one key — `site_content` must never get a
// generic editor again (see CLAUDE.md, "Loyalty admin"), and
// `loyaltyEditor.test.ts` fails on a route that writes an unconstrained key.
//
// 🔴 **Absent means ON; unreadable means DON'T SEND.** No row is every store
// that has never touched the switch, so it must keep today's behaviour. But if
// the row cannot be READ, the owner may have switched it off, and emailing
// customers against that decision is the worse failure — the cron simply tries
// again tomorrow. Same empty-vs-broken rule as `dbFallback.ts`.
//
// Import-free.

export const ABANDONED_CART_EMAIL_KEY = 'abandoned_cart_email_enabled';

/** Stored value → on/off. Missing / blank → on (the historical default). */
export function abandonedCartEnabledFrom(value: string | null | undefined): boolean {
  if (value == null) return true;
  const v = value.trim().toLowerCase();
  if (v === '') return true;
  return !(v === '0' || v === 'false' || v === 'off' || v === 'no');
}

/** On/off → the value written. */
export function abandonedCartValue(enabled: boolean): string {
  return enabled ? '1' : '0';
}
