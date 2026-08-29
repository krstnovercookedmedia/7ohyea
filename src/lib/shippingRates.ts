/**
 * Shipping prices the storefront quotes — and nothing else.
 *
 * Deliberately dependency-free. These values are needed by `cart/page.tsx`,
 * which is a **client** component, and the obvious home for them (`shipping.ts`)
 * carries eleven hundred lines of Shippo and ClickShip API code plus
 * `reportError`, which reaches `createServiceClient`. Importing that from the
 * cart would ship the entire carrier integration to every visitor's browser to
 * read two numbers.
 *
 * Same split, and the same reason, as `uploadKey.ts` vs `upload.ts`. Keep this
 * file free of imports — `shippingRates.test.ts` fails the build if any appear.
 * `shipping.ts` re-exports these, so server code can carry on importing from
 * there.
 */

/**
 * What shipping costs when no live carrier rate is available.
 *
 * ⚠️ This is a FALLBACK, not the normal path. Shippo is connected: a real
 * checkout to Niagara Falls quotes UPS Standard at $15.35, and the owner reports
 * typical charges of $15–20. The comment here used to say "which is every order
 * today, since neither SHIPPO_API_KEY nor CLICKSHIP_API_KEY is set" — true when
 * written, wrong now, and the reason two pages went on advertising a flat $12
 * that no customer was actually paying.
 *
 * It still applies when the address is incomplete, the carrier call fails, or
 * every quote is filtered out — which is why the cart names it in its
 * "couldn't get live rates" notice, the one place a customer really will pay it.
 *
 * **No customer-facing page may quote a shipping price**, because none of them
 * can know which of the two applies. `shippingCopy.test.ts` enforces that — with
 * one exception, the cart's "couldn't get live rates" notice, which must
 * interpolate this constant rather than type a figure.
 *
 * ## Why 20 and not 12
 *
 * Raised from 12 on 2026-08-29. It fires precisely when the carrier could not be
 * asked — a bad postal code, a Shippo outage, every quote filtered out — which is
 * when the true cost is least knowable, so it belongs at the TOP of the observed
 * range rather than below it. Observed: UPS Standard $15.35 to Niagara Falls, and
 * $15–20 typical per the owner. At 12 every fallback order lost several dollars
 * of margin silently, and the failure is invisible: the customer pays, the label
 * costs more, and nothing reconciles the two.
 *
 * It is a judgement call, not a measurement, and it is one number in one file —
 * change it here and the cart notice, the quote and the tests all follow.
 */
export const FLAT_RATE_FALLBACK = 20;

/**
 * There is no free-shipping threshold, deliberately.
 *
 * `FREE_SHIPPING_MIN = 300` and `qualifiesForFreeShipping()` used to live here
 * and were removed on 2026-08-29 at the owner's instruction: no free shipping,
 * at any order value. The history is worth keeping because this has now moved
 * twice. The SEO package that seeded the city pages advertised "free shipping on
 * orders over $300" in thirteen places while no such rule existed in the pricing
 * code — every claim false. That was closed by making the offer real. It is now
 * closed the other way: the rule is gone AND so is every mention of it, which
 * `shippingCopy.test.ts` enforces so the pages cannot drift back into promising
 * something checkout will not honour.
 */
