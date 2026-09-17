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

/**
 * Which province a postal code belongs to, from its first letter.
 *
 * 🔴 Why this is needed: **the checkout form pre-selects `BC`**, and the
 * province is what `calcTax` charges from. An Alberta customer who never
 * touches the dropdown is billed 12% instead of 5% — $14 too much on a $200
 * order, and PST collected from someone who does not owe it. Ontario runs the
 * other way and the store absorbs a point.
 *
 * ⚠️ **No order has ever actually done this** — checked against the live
 * `orders` table 2026-09-17, zero province/postal mismatches across the whole
 * history. Customers do change the dropdown. So this is a guard on a hazard,
 * not a repair of a live fault, and that is exactly why it is a CHECK and not a
 * removal of the default: dropping the pre-selection would add a required step
 * to checkout on the phone path that carries ~99% of traffic, to prevent
 * something that has not happened, while this costs nothing to anyone who fills
 * the form correctly.
 *
 * 🔑 The evidence it can happen at all is in `error_log`: fourteen live rate
 * quotes went out with province `BC` and a postal code from somewhere else
 * (`T5G2L7` Edmonton, `M4P1P9` Toronto, `B2H1X3` Nova Scotia…), each rejected
 * by UPS with "invalid for BC Canada". Those were people mid-typing who fixed
 * it before paying. Nothing guarantees the next one does.
 *
 * The first letter is assigned strictly by province, so this is decisive rather
 * than a guess. Returns null for anything it cannot place, which the callers
 * treat as "no opinion" — the same permissive direction as `cleanSoldOutPacks`.
 * ⚠️ `X` is NT **and** NU and `Y` is YT, so X is deliberately absent: a code
 * that maps to two provinces cannot contradict either of them.
 */
const POSTAL_PROVINCE: Record<string, string> = {
  A: 'NL', B: 'NS', C: 'PE', E: 'NB',
  G: 'QC', H: 'QC', J: 'QC',
  K: 'ON', L: 'ON', M: 'ON', N: 'ON', P: 'ON',
  R: 'MB', S: 'SK', T: 'AB', V: 'BC', Y: 'YT',
};

export function provinceForPostal(postal: unknown): string | null {
  if (!isCanadianPostal(postal)) return null;
  return POSTAL_PROVINCE[normalizePostal(String(postal))[0]] || null;
}

/**
 * True when the province and the postal code name different places.
 *
 * Both have to be readable before this can say anything: an incomplete postal
 * code is already refused by its own rule, and reporting a second, vaguer
 * problem on top of it would send the customer looking at the wrong field —
 * the mistake the "empty vs incomplete" messages exist to avoid.
 */
export function provinceMismatch(province: unknown, postal: unknown): string | null {
  const expected = provinceForPostal(postal);
  if (!expected) return null;
  const got = String(province || '').trim().toUpperCase();
  if (!got || got === expected) return null;
  return expected;
}
