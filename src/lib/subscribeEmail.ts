// The confirmation a newsletter signup gets.
//
// 🔴 There was none. `/api/subscribe` validated, rate-limited, upserted a row
// and returned `{ok:true}` — nothing reached the subscriber, and the upsert was
// wrapped in `catch {}` with the route answering ok regardless, so a failed
// insert showed the visitor a tick and left no row and no trace. Reported as
// "subscribe email not working" 2026-08-12; it was never built, not broken.
//
// ⚠️ IT PROMISES NOTHING THE FORM DID NOT. The panel says "Discount codes,
// restock alerts and new drops, straight to your inbox" — codes in future
// sends, NOT a welcome discount. Inventing one here would be a promise the
// owner never made and a cost she never agreed to, arriving in the one message
// a new subscriber is guaranteed to read. If a welcome code is ever wanted it
// is a decision plus a real `discount_codes` row, not a line of copy.
//
// Pure and import-free so the copy can be tested without sending anything.

/** What the subject line says. One place, so the test and the route agree. */
export const SUBSCRIBE_SUBJECT = "You're on the 7OHYEA list";

/**
 * The body, for `emailWrapper()`.
 *
 * 🔴 The unsubscribe link is not optional and is not politeness. This is the
 * first message in a commercial stream to a Canadian address, so CASL wants a
 * working opt-out and a physical mailing address in it — the address comes from
 * `emailWrapper()`'s own footer (`BUSINESS_ADDRESS`), which is why this body
 * must always be wrapped rather than sent on its own.
 *
 * The link is a signed one-click URL, the same kind a campaign carries: it can
 * only ever unsubscribe the address it was signed for, so knowing somebody's
 * email is not enough to remove them from the list.
 */
export function subscribeWelcomeHtml(unsubUrl: string): string {
  return `
      <h1 style="margin:0 0 14px;font-size:21px;font-weight:700;color:#111827">You're on the list</h1>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#374151">
        Thanks for subscribing to 7OHYEA. You'll hear from us when there's something worth sending:
        discount codes, restock alerts, and new products as they land.
      </p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#374151">
        Nothing else. We don't send on a schedule, and we don't pass your address to anyone.
      </p>
      <p style="margin:0 0 20px">
        <a href="https://7ohyea.ca/shop" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:8px">Browse the shop &rarr;</a>
      </p>
      <p style="margin:0;padding-top:18px;border-top:1px solid #e5e7eb;font-size:11.5px;color:#9ca3af;line-height:1.5">
        You're receiving this because you subscribed at 7ohyea.ca.
        <a href="${unsubUrl}" style="color:#9ca3af;text-decoration:underline">Unsubscribe</a>. For laboratory and research use only.
      </p>`;
}
