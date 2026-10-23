/**
 * What every newsletter signup on the site says it is for.
 *
 * Owner's to-do, 2026-10-22: "Improve the checkout checkbox copy so it sells
 * the benefit". The checkbox said "Email me discount codes, restock alerts and
 * new drops" — a description of the mechanism (emails) rather than of what the
 * customer gets. The suggested "Get sales 24h early" was put to the owner and
 * DECLINED as a timing promise every future sale would have to keep; this is
 * the softer wording they chose.
 *
 * 🔴 ONE module because the same promise now appears on six surfaces — the
 * checkout box, the post-order invite, the product page, the cart, the blog
 * article and the footer. Written out separately they drift, and the one that
 * drifts is the one that over-promises (the `trackingUrl()` failure, applied
 * to copy).
 *
 * ⚠️ Promises NOTHING the store does not already do: campaigns carry discount
 * codes to subscribers only, and restock news goes out as a campaign. No
 * figure, no timing, no "first order" — that offer belongs to the popup alone,
 * which mints a real code (see `welcomeOffer.ts`). `signupCopy.test.ts` and
 * `checkoutOptIn.test.ts` both fail on a `% off` here.
 *
 * Import-free: every caller is a client component.
 */

/** The headline benefit. Short enough for one line beside a checkbox. */
export const SIGNUP_BENEFIT = 'Get subscriber-only deals + restock alerts';

/** The line under it. States the way out, which is what makes the ask fair. */
export const SIGNUP_FINE_PRINT = 'Optional — unsubscribe from any email in one click.';

/** What a compact form says once it has worked. */
export const SIGNUP_DONE = "You're on the list. Watch your inbox.";
