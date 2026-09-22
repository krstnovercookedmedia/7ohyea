/**
 * Is this delivery address a PO box (or General Delivery)?
 *
 * 🔴 **Canada Post is the only carrier this store sells that delivers to one.**
 * Purolator and UPS cannot deliver to a PO box at all — `shipServices.ts`
 * already records that, which is why Canada Post's option carries "Must use for
 * PO Boxes" and why `applyServiceRules()` never drops the carrier entirely.
 * What was missing is anything stopping the other two being *offered*: a PO-box
 * customer could pick Purolator, pay for it, and find out days later.
 *
 * 🔑 **Freightcom refuses the request outright, which is what made this
 * visible.** From the live `error_log` (`shipping.clickship.norates`, **68
 * occurrences**, still climbing when it was fixed):
 *
 *     status: { done: true, total: 0, complete: 0 }
 *     street: "PO BOX 99900 YS 124 995"   to: "Sechelt BC V0N 0B7"
 *
 * `total` is the number of carriers Freightcom **queried** — zero means it
 * rejected the request before asking anyone. So asking ClickShip about a PO box
 * spends ~12s of the quote's budget to be told nothing, every time, and writes
 * the loudest row in the error log while it does it.
 *
 * ⚠️ **Which way to be wrong.** A false positive costs a customer the choice of
 * two carriers they may well have been able to use — annoying, and Canada Post
 * still delivers to them. A false negative is the current bug: a parcel sold on
 * a carrier that will not deliver it. So the patterns below lean permissive,
 * but only where a match is genuinely unambiguous — see the start-of-line rule.
 *
 * ⚠️ **Import-free.** The cart is a client component and may need to say why
 * the carrier list is short. Same rule as `shippingRates.ts` / `fx.ts` /
 * `shipServices.ts` / `packStock.ts`.
 */

/**
 * The carriers that deliver to a PO box.
 *
 * 🔴 **Matched case- and spacing-insensitively by `carrierAllowed()`**, the
 * same comparison the `SHIP_CARRIERS` allow-lists use, so "canada post" and
 * "Canada_Post" both work and this cannot drift from how carriers are named
 * everywhere else.
 *
 * ⚠️ **This is a fact about the postal system, not a configuration.** It is not
 * an env var for the reason `SERVICE_RULES` is not one: an unset variable means
 * "allow everything", which here would silently start selling Purolator to PO
 * boxes again with nothing to report it.
 */
export const PO_BOX_CARRIERS = ['Canada Post'];

/**
 * Upper-cased, periods removed, whitespace collapsed.
 *
 * Periods first so `P.O. BOX` and `PO BOX` reach the patterns as one string —
 * both are typed, and a pattern per spelling is a pattern that misses the third.
 */
function normalize(s: string): string {
  return String(s || '').toUpperCase().replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Anywhere in the line. Every one of these names the postal system explicitly,
 * so there is no ordinary street address that contains them by accident.
 *
 * ⚠️ `CP` and `BP` (the Quebec abbreviations for *case postale* / *boîte
 * postale*) **must be followed by a number**. Bare, they are two letters that
 * appear in plenty of real names; with digits after them they are a box.
 *
 * **GENERAL DELIVERY / POSTE RESTANTE are in deliberately.** They are not PO
 * boxes, but they are held at a postal outlet for collection, so they carry the
 * same constraint for exactly the same reason — a courier has nowhere to leave
 * the parcel and nobody to hand it to.
 */
const ANYWHERE = [
  /\bP\s?O\s?BOX\b/,
  /\bPOST(AL)? OFFICE BOX\b/,
  /\bCASE POSTALE\b/,
  /\bBOITE POSTALE\b/,
  /\bC\s?P\s*\d/,
  /\bB\s?P\s*\d/,
  /\bGENERAL DELIVERY\b/,
  /\bPOSTE RESTANTE\b/,
];

/**
 * A bare `BOX 45`, and **only at the start of the line**.
 *
 * 🔴 The anchor is what makes this safe. `123 Main St, Box 5` is far more
 * likely a unit or a mail slot at a business than a postal box, and dropping
 * two carriers for it would be wrong; a line that *opens* with `BOX 45` is a
 * postal box essentially every time in Canada.
 *
 * ⚠️ The trailing `\d` matters as much as the anchor: it is what keeps
 * `Box Hill Road` and `Boxwood Ave` out. `\b` alone would take the first and
 * the word boundary alone would not save the second.
 */
const AT_START = /^BOX\s*\d/;

/**
 * True when the destination is a PO box, so only `PO_BOX_CARRIERS` can serve it.
 *
 * ⚠️ **Checks the UNIT line too.** The street line is where it belongs, but
 * "PO Box 45" typed into the apartment/unit box is an ordinary thing for a
 * customer to do, and reading only `street` would miss it entirely — the field
 * is sent to both carriers as address line 2, so the parcel would be labelled
 * for a box by a carrier that cannot deliver to one.
 */
export function isPoBox(street?: string | null, unit?: string | null): boolean {
  for (const line of [normalize(street ?? ''), normalize(unit ?? '')]) {
    if (!line) continue;
    if (AT_START.test(line)) return true;
    if (ANYWHERE.some(re => re.test(line))) return true;
  }
  return false;
}
