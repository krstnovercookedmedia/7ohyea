// Recipient phone number handling, for shipping.
//
// Dependency-free and free of `node:` imports, because the cart page is a client
// component — same reason postal.ts exists separately from shipping.ts.
//
// WHY A PHONE IS COLLECTED AT ALL. src/lib/shipping.ts has always sent
// `phone_number` on the destination address and has always sent it empty,
// because nothing anywhere asked for one. Purolator — the carrier most of these
// orders go out with — uses the recipient phone for delivery exceptions and
// re-delivery; without it a failed delivery goes to a depot hold or straight
// back, with nobody called. Some express services also refuse or downgrade a
// shipment with no recipient phone, and Shippo's address validation flags it,
// which produces an empty rate list that looks exactly like "Shippo is off".

/**
 * A trailing extension: `ext 9`, `ext. 210`, `x22`, `#4`.
 *
 * Anchored to the end and required to be followed by digits, so it cannot eat
 * part of a real number.
 */
const EXTENSION = /\s*(?:ext\.?|extension|x|#)\s*\d+\s*$/i;

/**
 * The digits of a phone number, ignoring how it was typed.
 *
 * `(250) 555-0134`, `250-555-0134` and `250 555 0134` are the same number, and a
 * customer should not have to guess which format is wanted.
 *
 * An extension is DROPPED rather than concatenated. Stripping punctuation from
 * "(250) 555-0134 ext. 9" would otherwise yield 12505550134**9** — a twelve-digit
 * number that passes every length check and dials nowhere. Losing the extension
 * is a smaller failure than storing a number that cannot be called at all, and
 * the courier's use for this field is the main line.
 */
export function phoneDigits(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v.replace(EXTENSION, '').replace(/\D/g, '');
}

/**
 * Is this plausibly a phone number a carrier can call?
 *
 * Deliberately loose. The rule is 10 to 15 digits: 10 covers North America, and
 * 15 is the E.164 maximum, so an international number a Canadian customer is
 * reachable on still passes. A leading `1` on an 11-digit number is the North
 * American country code and is fine.
 *
 * What it will NOT do is guess. Rejecting a real number is worse than passing an
 * odd one to the carrier, which validates properly and says why — the same
 * judgement isCanadianPostal() makes about D/F/I/O/Q/U.
 */
export function isValidPhone(v: unknown): boolean {
  const d = phoneDigits(v);
  return d.length >= 10 && d.length <= 15;
}

/**
 * What gets stored and sent to the carrier.
 *
 * Digits only, except a leading `+` for anything that is not plainly North
 * American — carrier APIs accept E.164 and are inconsistent about punctuation.
 * An 11-digit number starting 1 is normalised to its 10 significant digits so
 * the same person typing `+1 250 555 0134` and `250-555-0134` is stored once.
 */
export function normalizePhone(v: string): string {
  const d = phoneDigits(v);
  if (d.length === 11 && d.startsWith('1')) return d.slice(1);
  if (d.length === 10) return d;
  return d ? `+${d}` : '';
}

/**
 * `(250) 555-0134` for display, when we have exactly a North American number.
 *
 * Anything else is returned as it was stored: inventing a format for a number
 * whose shape we don't know is how a perfectly good international number ends up
 * looking wrong on a packing slip.
 */
export function formatPhone(v: string): string {
  const d = phoneDigits(v);
  if (d.length !== 10) return v;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}
