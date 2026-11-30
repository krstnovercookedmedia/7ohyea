/**
 * Turning the checkout form into the contact Square uses to verify a buyer.
 *
 * 🔑 **This exists so the verification step cannot be quietly half-fed.**
 * Every field here is optional in Square's own type, so a contact missing
 * most of itself is accepted without complaint — it simply verifies less
 * often, and the only symptom is a liability shift that stops happening.
 * Building it in one tested place is what stops that drifting.
 *
 * ⚠️ **Import-free**, like `shippingRates.ts` / `fx.ts` / `packStock.ts`: the
 * cart is a client component and reads this, so anything reachable from here
 * ships to every visitor.
 */

/** Mirrors Square's `BillingContact`. Every field is optional to Square. */
export type SquareBillingContact = {
  givenName?: string;
  familyName?: string;
  addressLines?: string[];
  city?: string;
  state?: string;
  postalCode?: string;
  countryCode?: string;
  email?: string;
  phone?: string;
};

export type BillingSource = {
  name: string;
  email: string;
  phone: string;
  address: string;
  unit: string;
  city: string;
  province: string;
  postal: string;
};

/**
 * Split a single name field into Square's two.
 *
 * 🔑 **The LAST word is the family name, not the first.** "Mary Jane Watson"
 * is far more often a two-part given name than a two-part surname, so taking
 * the first token as `givenName` would file her as "Mary / Jane Watson".
 * Neither reading is right every time — this one is right more often, and a
 * wrong split costs a slightly lower verification rate rather than a refusal.
 *
 * ⚠️ A single word becomes the GIVEN name with no family name, never the
 * reverse: Square's own docs single out `givenName` as the field that
 * matters, so a mononym belongs there.
 */
export function splitName(full: string): { givenName?: string; familyName?: string } {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return {};
  if (parts.length === 1) return { givenName: parts[0] };
  return {
    givenName: parts.slice(0, -1).join(' '),
    familyName: parts[parts.length - 1],
  };
}

/**
 * The billing contact for `payments.verifyBuyer()`.
 *
 * ⚠️ **Built from the SHIPPING address, because that is all checkout
 * collects.** For the overwhelming majority of orders they are the same
 * address, and a close match verifies better than an empty contact. Asking
 * for a separate billing address to raise the match rate would cost five
 * more fields on a checkout where ~99% of traffic is a phone — a far larger
 * loss than the one it prevents.
 *
 * 🔴 **Empty fields are OMITTED, never sent as `''`.** An empty string is a
 * value Square will try to match and fail on, where an absent field is
 * simply not checked — so a blank unit line would actively lower the
 * verification rate rather than leaving it alone.
 */
export function billingContactFor(src: BillingSource): SquareBillingContact {
  const addressLines = [src.address, src.unit]
    .map(v => String(v || '').trim())
    .filter(Boolean);

  const contact: SquareBillingContact = {
    ...splitName(src.name),
    // Canada-only storefront. Square wants the 2-letter ISO code, so the
    // long form would simply fail to match.
    countryCode: 'CA',
  };

  if (addressLines.length) contact.addressLines = addressLines;
  const city = String(src.city || '').trim();
  if (city) contact.city = city;
  const state = String(src.province || '').trim();
  if (state) contact.state = state;
  const postalCode = String(src.postal || '').trim();
  if (postalCode) contact.postalCode = postalCode;
  const email = String(src.email || '').trim();
  if (email) contact.email = email;
  const phone = String(src.phone || '').trim();
  if (phone) contact.phone = phone;

  return contact;
}

/**
 * The amount as Square's verification step wants it.
 *
 * 🔴 **A DECIMAL STRING, not cents.** `verifyBuyer` takes `"143.53"` while
 * the Payments API one call later takes `14353` — the same money in two
 * shapes, in two adjacent files. Passing cents here asks the issuer to
 * verify a purchase a hundred times larger than the real one, which is
 * precisely what a challenge flow exists to refuse.
 *
 * ⚠️ Always two decimal places. CAD has fractional denominations, so `"143"`
 * and `"143.5"` are both valid-looking and neither is what was charged.
 */
export function verifyAmount(total: number): string {
  const n = Number(total);
  if (!Number.isFinite(n) || n < 0) return '0.00';
  return n.toFixed(2);
}
