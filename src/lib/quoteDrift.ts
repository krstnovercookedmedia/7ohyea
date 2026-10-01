/**
 * 🔴 THE INVARIANT: what the cart SHOWED is what the store CHARGED.
 *
 * Kyle, 2026-09-28, with a screenshot: *"totals are wrong in the cart, see if
 * you can figure out this glitch… come up several times now"*. A 100-pack line
 * reading **$178.50** above a subtotal of **$300.00**, with the tax and the
 * total both computed off the $300. The cause is recorded in CLAUDE.md under
 * "THE CART HAD TWO CATALOGUES" and is fixed.
 *
 * 🔑 **This module is not about that cause.** It is about the property every
 * cause of that shape shares: the customer read one number off the screen, the
 * server charged another, and **nothing anywhere compared the two**. The fault
 * reached a customer, who told Kyle, who told Kristine, and days passed — the
 * same delay `/api/cron/shipping-watch` exists to close for the flat shipping
 * rate. Instrumenting causes one at a time only ever covers the ones somebody
 * has already thought of; comparing the two figures covers the ones nobody has.
 *
 * 🔴 **It REPORTS, it never refuses.** `priceOrder` is already authoritative —
 * the customer was charged correctly throughout Kyle's bug; what was wrong was
 * the number they agreed to. Blocking a sale to prevent a display fault turns a
 * conversion bug into a lost order, which is a worse trade and not ours to
 * make. The standing rule from the shipping work applies unchanged: record it,
 * let the order through.
 *
 * ⚠️ **Import-free**, so the comparison can be read and tested without pulling
 * the checkout pipeline in behind it. Same rule as `shippingRates.ts` / `fx.ts`
 * / `shipServices.ts`.
 */

/** Half a cent. Both sides round to cents, so anything above this is real. */
const EPSILON = 0.005;

/**
 * 🔴 **The tolerance is a rounding epsilon, NOT a band**, and that is the whole
 * difference between this and `SHIPPING_DRIFT_TOLERANCE`. Shipping has a real
 * reason to move — the carriers re-price between the cart's quote and the
 * order's, which is why that one allows $3. These figures have none: both sides
 * are the *same arithmetic over the same catalogue*, so the only legitimate
 * difference is the last bit of a float. A band here would hide exactly the
 * class of fault this exists for. Kyle's was $121.50 and obvious; the next one
 * may be four cents on one line, which is the one nobody reports.
 */
export const DRIFT_FIELDS = ['subtotal', 'tax', 'total'] as const;
export type DriftField = (typeof DRIFT_FIELDS)[number];

export type ShownTotals = {
  subtotal?: unknown;
  shipping?: unknown;
  tax?: unknown;
  total?: unknown;
};

export type ChargedTotals = {
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
};

export type Drift = {
  field: DriftField;
  /** What the customer read off the screen. */
  shown: number;
  /** What `priceOrder` charged. */
  charged: number;
  /** Signed, `shown - charged`. A cart that OVERSTATES and one that understates
   *  are different faults and a bare magnitude cannot tell them apart — the
   *  same reasoning as `shipping.drift`'s signed `absorbed`. */
  diff: number;
};

export type DriftReport = {
  drifts: Drift[];
  /** Did the cart send any figure at all. See `claimed` below. */
  claimed: boolean;
  /** `shown - charged` for shipping, or null when the cart claimed none. */
  shippingDelta: number | null;
  /** Fields not compared, and why they could not be. */
  skipped: DriftField[];
};

/**
 * A strict numeric read.
 *
 * ⚠️ **Deliberately not `Number()` alone**, for the reason `validateSalePercent`
 * does not use it: `Number('0x10')` is 16 and `Number('1e1')` is 10, both finite
 * and both a figure nobody displayed. Here that would not cost money — it would
 * manufacture a **false mismatch**, and a detector that cries wolf is one whose
 * next row nobody reads. That is this file's whole failure mode.
 */
function money(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && /^-?\d*\.?\d+$/.test(v.trim())) {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Compare the figures the cart displayed against the figures the server
 * charged.
 *
 * 🔴 **`subtotal` is compared ALWAYS and is the load-bearing one.** It is the
 * catalogue priced against the same line items at both ends, so it has no
 * legitimate reason to differ by a cent — which is precisely why the two
 * catalogues diverging showed up there first and worst.
 *
 * 🔴 **`tax` and `total` are compared ONLY when shipping agrees**, and skipped
 * with a reason when it does not. Tax is charged on shipping as well as goods,
 * so a carrier re-pricing between the cart's quote and the order's legitimately
 * moves both downstream figures — and `shipping.drift` already owns that, with
 * its own $3 band and its own decision that the customer pays the shown price.
 * Netting it out here would mean a second copy of `calcTax`, which is the
 * `trackingUrl()` failure: two implementations of one rule, drifting apart,
 * with the wrong one deciding what gets reported.
 *
 * ⚠️ **The cost of that, stated rather than hidden:** a shipping drift masks a
 * tax bug on the same order. Accepted — the subtotal check still runs, it is
 * the one that catches this whole class, and a tax fault that only ever appears
 * alongside a carrier re-price is not a shape anything here has produced.
 *
 * ⚠️ **Shipping is never itself a drift row.** `shipping.drift` records it
 * already, deliberately as `alert: false`, because the store has decided to
 * absorb it. Reporting it a second time under an alerting scope would put a
 * known, accepted, already-instrumented condition at the top of a screen headed
 * "failures the store recovered from silently" — the trap the ClickShip label
 * row cost 125 occurrences to learn.
 */
export function compareTotals(shown: ShownTotals, charged: ChargedTotals): DriftReport {
  const s = {
    subtotal: money(shown.subtotal),
    shipping: money(shown.shipping),
    tax: money(shown.tax),
    total: money(shown.total),
  };

  // 🔑 `claimed` answers "did the cart tell us what it displayed at all". It is
  // NOT reported at runtime — an absent figure is the ordinary state of a
  // crafted body, and a permanent row for it is how a log stops being read
  // (the `quoteToken.ts` lesson about `absent` / `no-key`). What it is for is
  // the test: `cartCatalog.test.ts` pins that the cart posts all four, so the
  // day this detector would go dark the BUILD fails instead of the screen
  // quietly reporting nothing for ever.
  const claimed = Object.values(s).some(v => v !== null);

  const shippingDelta = s.shipping === null ? null : s.shipping - charged.shipping;
  const shippingAgrees = shippingDelta !== null && Math.abs(shippingDelta) <= EPSILON;

  const drifts: Drift[] = [];
  const skipped: DriftField[] = [];

  for (const field of DRIFT_FIELDS) {
    const shownValue = s[field];
    // Not claimed: nothing to compare. Silence, not a finding — an absent
    // figure is evidence of nothing at all.
    if (shownValue === null) continue;

    // Downstream of shipping, and shipping did not agree (or was never
    // claimed, so we cannot tell). Comparing anyway would report a carrier
    // re-price as a cart bug, every time one happened.
    if (field !== 'subtotal' && !shippingAgrees) {
      skipped.push(field);
      continue;
    }

    const chargedValue = charged[field];
    const diff = shownValue - chargedValue;
    if (Math.abs(diff) > EPSILON) {
      drifts.push({ field, shown: shownValue, charged: chargedValue, diff });
    }
  }

  return { drifts, claimed, shippingDelta, skipped };
}

/**
 * The `record_error` message for one drift.
 *
 * 🔴 **The order number is NOT in here**, and that is not tidiness.
 * `record_error` fingerprints on the message with digits collapsed to `#`, and
 * an order number is base36 — **the letters survive**, so every order would
 * mint its own row, its own count and its own alert. It goes in the detail, the
 * same rule and the same reason as the `shipping.*` rows.
 *
 * 🔑 **The FIELD is in here**, so each of the three gets its own row and its own
 * count. They mean different things: a subtotal gap is the catalogue, a tax gap
 * is the base it was charged on, a total gap with both of those clean is the
 * cart's own addition. One merged fingerprint would bury which.
 */
export function driftMessage(field: DriftField): string {
  return `the cart displayed a ${field} the server did not charge`;
}
