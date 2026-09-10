// Canadian postal code validation.
//
// Deliberately dependency-free and free of `node:` imports, because the cart page
// is a client component and importing this from src/lib/shipping.ts would drag
// server-side reporting (and Supabase) into the browser bundle — the same reason
// storageKey lives in uploadKey.ts.
//
// Why this exists: the cart quoted live rates as soon as the postal field held 6
// characters, and "L2H 2M" — a half-typed code — is 6 characters. So every
// customer mid-typing fired a real Shippo request that both carriers rejected,
// which then recorded a `shipping.shippo.norates` row. That scope is supposed to
// mean "Shippo is misconfigured"; 16 of the first 17 rows in error_log were
// actually somebody still typing.

/**
 * A1A 1A1 — letter, digit, letter, optional space/hyphen, digit, letter, digit.
 *
 * D, F, I, O, Q and U never appear in Canadian postal codes, and W and Z never
 * lead. Those exclusions are deliberately NOT enforced: rejecting a code the post
 * office would have accepted is worse than passing a typo through to the carrier,
 * which validates properly anyway and tells us why.
 */
const CA_POSTAL = /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/;

/** True if `v` is a complete, well-formed Canadian postal code. */
export function isCanadianPostal(v: unknown): boolean {
  return typeof v === 'string' && CA_POSTAL.test(v.trim());
}

/** `A1A1A1` — uppercase, no separator. What carrier APIs expect. */
export function normalizePostal(v: string): string {
  return v.trim().toUpperCase().replace(/[ -]/g, '');
}

/**
 * `A1A 1A1` — uppercase, one space. Canada Post's own display form, and what
 * gets STORED on an order.
 *
 * Not the same job as `normalizePostal`, which strips the separator for a
 * carrier request. This one is read by people: it appears in the admin order
 * screen, the order email and on the shipping label, and the customer types it
 * in every shape there is (`v9t5v3`, `V9T-5V3`, a trailing space from
 * autofill). Storing it as typed means one address renders three ways.
 *
 * Anything that isn't a complete code is returned trimmed and unchanged rather
 * than mangled — the caller has already refused it, and inventing a shape for
 * a value we rejected would only make the error harder to read.
 */
export function formatPostal(v: string): string {
  const n = normalizePostal(v);
  return CA_POSTAL.test(n) ? `${n.slice(0, 3)} ${n.slice(3)}` : v.trim();
}
