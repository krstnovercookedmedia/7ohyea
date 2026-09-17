/**
 * What is actually in the parcel, in kilograms.
 *
 * 🔴 **The estimate this replaces was wrong by a factor of fifty, per pack.** It
 * was `0.2 kg + 0.05 kg × itemCount`, and `itemCount` counts **packs**, not
 * units — the same `qty`-is-packs confusion that put "× 1 · $2.65" on a
 * customer's receipt. So a single tablet and a 100-pack declared the SAME
 * 0.25 kg, while five separate small orders in one basket declared 0.45 kg.
 * Both directions were wrong and neither tracked what was in the box.
 *
 * Owner, 2026-09-17, asked directly: **a single tablet weighs 0.001** — one
 * gram. That is the number this file is built on.
 *
 * ## The one formula, and why it is not "units × 1 g"
 *
 * 🔴 **A "unit" means different things for a tablet and a powder**, and reading
 * them alike is a tenfold error on every powder order. Powder quantities are
 * stored in TENTHS OF A GRAM — `pack: 10` is one gram — so 50 g of powder is
 * `pack: 500`, and counting that as 500 grams would declare half a kilo for a
 * 50 g pouch.
 *
 * `products.unit` already carries the divisor (`{label:'g', per:10}`), and a
 * tablet has no `unit` at all. So one expression covers both:
 *
 *     kg = units / (per × 1000)      per defaults to 1
 *
 *   100 tablets  → 100 / (1 × 1000)  = 0.100 kg   ✓ 100 g
 *   50 g powder  → 500 / (10 × 1000) = 0.050 kg   ✓ 50 g
 *
 * A tablet weighing one gram is what makes the tablet case come out right with
 * `per = 1`; if that figure is ever re-measured, `TABLET_KG` is the only place
 * it lives.
 *
 * ⚠️ **The owner wrote ".001" without a unit, and this reads it as KILOGRAMS**
 * (one gram a tablet), which is the ordinary weight of a pressed tablet. Read as
 * pounds it would be 0.45 g instead — and it is worth knowing that **the billed
 * tier is identical either way** for any realistic order, because the mailer
 * dominates: 200 tablets is 0.40 kg on this reading and 0.29 kg on the other,
 * and both bill at 1 lb. Nothing here is on a knife edge.
 *
 * ⚠️ **Import-free.** Same rule as `shippingRates.ts` — the checkout path and
 * the tests both read it, and it must not drag the carrier integration along.
 */

/** One gram. Owner-measured 2026-09-17. The only place this figure lives. */
export const TABLET_KG = 0.001;

/** A line as stored on an order, plus what its product is sold by. */
export interface WeighedItem {
  qty?: number | null;
  /** Units per pack. For a powder this is tenths of a gram. */
  pack?: number | null;
  /** `products.unit` — `{per: 10}` for a powder, absent for a tablet. */
  unit?: { per?: number | null } | null;
}

function positive(v: unknown, fallback = 1): number {
  const n = Math.floor(Number(v) || 0);
  return n > 0 ? n : fallback;
}

/**
 * The weight of the goods, excluding packaging.
 *
 * ⚠️ Returns 0 for an empty list rather than guessing. The caller adds the
 * mailer, and a parcel of just packaging is the honest answer to "nothing was
 * ordered" — inventing content weight would put a rate on an empty cart.
 */
export function contentWeightKg(items: WeighedItem[] | undefined | null): number {
  if (!Array.isArray(items) || !items.length) return 0;
  const kg = items.reduce((sum, it) => {
    const units = positive(it?.qty) * positive(it?.pack);
    // `per` is the divisor that turns stored units into grams: 10 for a powder
    // sold in tenths, 1 (absent) for anything sold by the item.
    const per = positive(it?.unit?.per);
    return sum + (units * TABLET_KG) / per;
  }, 0);
  // Rounded to the gram. Unrounded this is binary floating point and
  // `String(weight)` sends all seventeen digits to the carrier, which Canada
  // Post and UPS both reject — the exact fault `defaultParcel` already carries
  // a note about, one field along.
  return Math.round(kg * 1000) / 1000;
}
