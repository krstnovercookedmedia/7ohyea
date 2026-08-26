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
 * What shipping costs when no live carrier rate is available — which is every
 * order today, since neither SHIPPO_API_KEY nor CLICKSHIP_API_KEY is set.
 *
 * Customer-facing copy quotes it from here rather than typing "$12" into a page
 * that then goes stale; `shippingCopy.test.ts` fails if any page names a flat
 * rate that isn't this number.
 */
export const FLAT_RATE_FALLBACK = 12;

/**
 * Merchandise subtotal at or above which shipping is waived, in CAD.
 *
 * A deliberate offer, decided by the owner — not a rate, and not derived from
 * anything the carriers return. Worth knowing the history: the SEO content
 * package that seeded the city pages advertised "free shipping on orders over
 * $300" in thirteen places while no such rule existed anywhere in the pricing
 * code, so every one of those claims was false and all thirteen were stripped
 * out. This makes the offer real instead, which is the other way to close the
 * same gap.
 *
 * Deliberately NOT env-configurable. The number appears in customer-facing copy,
 * and an environment variable can't rewrite prose — an override would quietly
 * make the pages false again, which is the exact failure being closed here.
 * Change it in this one place and the copy follows, because every page reads it
 * from here. `shippingCopy.test.ts` fails if any page names a different figure,
 * and also fails if this constant exists while nothing advertises it.
 *
 * Applied as >= rather than >: the copy says "over $300", so a cart landing on
 * exactly $300.00 gets a shade more than advertised, which nobody complains
 * about. Read strictly, a $300.00 cart paying $12 is a support ticket every
 * single time.
 */
export const FREE_SHIPPING_MIN = 300;

/**
 * Whether an order of this merchandise subtotal ships free.
 *
 * Measured on the subtotal BEFORE discounts and points, for one reason: the cart
 * shows shipping live, so a threshold measured after discounts would show free
 * shipping on a $310 cart and then take it back the moment a coupon was applied.
 * A charge appearing *because* the customer saved money is indefensible, and it
 * isn't what "orders over $300" says either.
 */
export function qualifiesForFreeShipping(subtotal: number): boolean {
  return subtotal >= FREE_SHIPPING_MIN;
}
