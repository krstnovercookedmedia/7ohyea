/**
 * What every newsletter signup on the site says it is for.
 *
 * 🔴 OWNER-APPROVED 2026-11-28 BRIEF: "Email me about new flavours and
 * restocks". It replaces "Get subscriber-only deals + restock alerts", which
 * was an OFFER FOR SIGNING UP — now banned outright, in every signup surface,
 * email, popup and banner. The list is a notice of what is new and what is
 * back, not a reward for joining. (History: the 2026-10-22 pass had already
 * declined "Get sales 24h early" as a timing promise; this goes one further and
 * drops the deal itself.)
 *
 * 🔴 ONE module because the same words appear on six surfaces — the checkout
 * box, the post-order invite, the product page, the cart, the blog article and
 * the footer. Written out separately they drift, and the one that drifts is
 * the one that over-promises (the `trackingUrl()` failure, applied to copy).
 * Read it in each place before changing it: it is a checkbox label, a field
 * label above "Join", and (via `SIGNUP_INVITE`) a question on the order screen.
 *
 * ⚠️ "flavours" collides with storeCopy.test.ts's 2026-08-28 ban on the word
 * anywhere in src. The 2026-11-28 brief is later and names this exact phrase,
 * so the intended resolution is a narrow exemption for the phrase "new
 * flavours" there (strip it before matching) — not a reworded promise.
 *
 * ⚠️ No deal, no discount, no code, no `% off`, no figure, no timing, no "first
 * order". `signupGrowth.test.ts` and `checkoutOptIn.test.ts` fail on each.
 *
 * Import-free: every caller is a client component.
 */

/** The headline. First person, because on the checkout it is a tickbox label. */
export const SIGNUP_BENEFIT = 'Email me about new flavours and restocks';

/**
 * The same promise as a question, for the post-order invite — the one surface
 * where the STORE is asking. "Email me about…?" reads as the customer quizzing
 * the shop. Kept beside SIGNUP_BENEFIT so the two are edited together.
 */
export const SIGNUP_INVITE = 'Want an email when new flavours and restocks land?';

/** The line under it. States the way out, which is what makes the ask fair. */
export const SIGNUP_FINE_PRINT = 'Optional — unsubscribe from any email in one click.';

/** What a compact form says once it has worked. */
export const SIGNUP_DONE = "You're on the list. Watch your inbox.";
