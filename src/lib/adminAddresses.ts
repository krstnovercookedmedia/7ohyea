// Where the store's admin mail goes.
//
// ⚠️ **Import-free, and that is what it is for.** `report.ts` has to decide who
// hears about a failure, and it cannot reach into `email.ts` to do it:
// `email.ts` reports its own send failures through `report.ts`, so a static
// import there is a cycle — which is why that file imports email *lazily*,
// inside the alert branch. The routing decision happens before that branch, so
// it lives here instead. Same split and same reason as `uploadKey.ts` vs
// `upload.ts`.

/**
 * Split a configured address value into real addresses.
 *
 * `ADMIN_EMAIL` accepts a comma- (or semicolon-) separated list, because the
 * owner and the agency both want the store's admin mail — order alerts, form
 * inquiries, carrier problems. One variable holding several addresses is the
 * shape somebody will actually maintain; a second variable per notification
 * class is a routing table nobody updates.
 *
 * ⚠️ **There is now exactly ONE exception to that, `ERROR_ALERT_EMAIL`, and
 * `alertRecipients()` below explains why it earns its place.** The note above
 * was written against a routing table with an entry per notification class;
 * this is one override for the one class that is not addressed to the shop at
 * all. Read that as the bar for a second one, not as permission for it.
 *
 * Blank entries are dropped rather than passed through: a trailing comma is the
 * obvious typo here, and an empty string in the array would make Resend reject
 * the entire send — so one stray character would silently stop ALL admin mail.
 */
export function splitAddresses(v: string | null | undefined): string[] {
  return String(v ?? '')
    .split(/[,;]/)
    .map(s => s.trim())
    .filter(Boolean);
}

/**
 * Scopes whose alert a SHOP person has to act on, whatever the error routing
 * says.
 *
 * 🔴 **`reportError`'s alert path carries two different kinds of mail**, and
 * that is the whole reason this function is not simply "read a different
 * variable". Nearly all of it is for whoever maintains the code — a scope
 * failing, a config value missing, a carrier refusing a booking. One of them is
 * not: a **returned or failed parcel** needs a refund, a re-ship or a
 * conversation, it is the one outcome nobody finds on their own, and it will sit
 * in the orders table unnoticed otherwise.
 *
 * So pointing "the errors" away from the store's inbox must not take that with
 * it — the parcel alert would stop reaching the only person who can act on it,
 * silently, and the symptom is a customer who never hears back.
 *
 * ⚠️ Deliberately a short explicit list rather than a prefix rule or a flag on
 * the call site. A prefix would fail the moment a developer-facing scope is
 * named `shipping.*` — which most of them already are — and a per-call-site
 * flag makes the next shop-facing alert route itself to the developer by
 * omission.
 */
export const SHOP_ALERT_SCOPES: readonly string[] = [
  'shipping.delivery.problem',
  // 🔴 A customer who has no order confirmation is the same shape as a returned
  // parcel: nobody finds it on their own, the person who can fix it is whoever
  // works the Orders screen (one click of Resend), and the symptom otherwise is
  // a customer who assumes the order did not go through and writes in — which
  // is exactly the two-a-day this was added for. It is NOT a developer's row.
  //
  // ⚠️ It alerts although it is about email failing, which is the one place the
  // "you cannot email someone to say email is broken" rule bends: `sendEmail`
  // has already exhausted its retries against ONE recipient by the time this
  // fires, and the usual cause is a per-message refusal rather than the account
  // being down. `record_error` allows one alert per fingerprint per hour, so
  // even a total outage cannot turn this into a storm.
  'order.confirmation_unsent',
  // 🔴 An article the writing tool published that makes a claim this shop
  // cannot make — a false statement about testing, LIVE on a public page under
  // our name. Nothing else can catch it: `testingCopy.test.ts` guards the repo
  // and this row never touches the repo, and since the owner asked for no
  // filter (2026-09-28) the article is not held back either, so this mail is
  // the entire mechanism. Whoever works /admin fixes it in a sentence; a
  // developer cannot — it is a claim about the SHOP, not a fault in the code.
  'blog.ingest.claim',
];

/** Values that mean "send these to nobody", beyond a blank string. */
const OFF = new Set(['off', 'none', 'no', 'false', '-']);

/**
 * Who is emailed when `scope` starts failing.
 *
 * - **`ERROR_ALERT_EMAIL` unset** → `ADMIN_EMAIL`, exactly as before. Unset and
 *   blank are different answers here: a deployment that has never heard of this
 *   variable must not lose its error alerts to it.
 * - **set** → those addresses instead, and *not* `ADMIN_EMAIL`. The point of
 *   the variable is that error alerts were landing on `SITE.contactEmail` —
 *   which is also `SITE.etransferEmail` — so they were arriving in the inbox
 *   where customer mail and e-Transfer payment notices are read.
 * - **set to blank, or `off` / `none` / `no` / `false` / `-`** → nobody. Every
 *   occurrence is still recorded in `error_log` and still shows on `/admin/dev`
 *   → Errors, so switching the mail off loses the push and nothing else.
 *
 * ⚠️ Removing the shop's address from `ADMIN_EMAIL` is NOT the same fix and is
 * why this exists: that variable also carries the new-order alert, the form
 * inquiries, the weekly subscriber digest, the campaign test send, and it is the
 * allow-list for the admin password reset. Editing it to quiet one class of mail
 * takes four others and a way back into `/admin` with it.
 */
/**
 * Just the two variables this reads — named for the reader, with an index
 * signature so `process.env` satisfies it. (Without one, TypeScript's weak-type
 * check rejects `ProcessEnv` as "having no properties in common".)
 */
export interface AlertEnv {
  ADMIN_EMAIL?: string;
  ERROR_ALERT_EMAIL?: string;
  [key: string]: string | undefined;
}

export function alertRecipients(scope: string, env: AlertEnv = process.env): string[] {
  const admins = splitAddresses(env.ADMIN_EMAIL);
  if (SHOP_ALERT_SCOPES.includes(scope)) return admins;

  const raw = env.ERROR_ALERT_EMAIL;
  if (raw === undefined) return admins;

  const value = raw.trim();
  if (!value || OFF.has(value.toLowerCase())) return [];
  return splitAddresses(value);
}
