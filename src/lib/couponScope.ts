/**
 * Which products a discount code is allowed to discount.
 *
 * 🔴 **Until 2026-09-17 every code discounted the WHOLE subtotal, and there was
 * no way to say otherwise.** `MOJITO15` — named after one product — came off a
 * $139 order of Fruit Punch tablets, and off everything else it was ever used
 * on. The owner: *"The mojito15 code has been applying to everything…. codes
 * like this need to apply to specific products."*
 *
 * 🔑 **It stayed hidden for weeks because the admin order screen showed no
 * money.** Quantities were listed, prices were not, and neither was the code or
 * what it took off — so the only way to see it was to add the numbers up from a
 * customer's own screenshot, which is how it was eventually caught. The two
 * halves shipped together on purpose: a rule nobody can audit is how this
 * happened in the first place.
 *
 * ## The design
 *
 * `discount_codes.product_ids` is a `text[]`. **NULL or empty means "everything"**,
 * which is what every existing code has, so nothing that works today changes —
 * the same nullable-means-unrestricted shape as `max_uses` and `expires_at`.
 * A non-empty list restricts the code to those products, and the saving is
 * computed on the **matching lines only**, never on the order.
 *
 * ⚠️ **Import-free**, because the checkout path and the tests both read it and
 * `coupons.ts` carries a Supabase client. Same rule as `shippingRates.ts`.
 */

/** One priced line of the order, as the pricing pipeline computes it. */
export interface ScopedLine {
  id: string;
  /** What this line costs after pack pricing and any product sale. */
  amount: number;
  /** Whether a product sale is already running on it (`products.sale_percent`). */
  onSale?: boolean;
}

/**
 * The stored column, made safe to use.
 *
 * ⚠️ **An unreadable value means UNRESTRICTED, and that is the deliberate
 * direction.** The alternative — treating a malformed column as "matches
 * nothing" — silently stops a working code from applying and reads to the
 * customer as the code being rejected for no reason. A code that discounts too
 * much shows up on an order; one that quietly refuses shows up as an abandoned
 * cart. Same fail-open reasoning as `cleanSoldOutPacks`.
 */
export function cleanProductIds(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(
    v.map(x => String(x ?? '').trim().toLowerCase()).filter(Boolean),
  )];
}

/** Is this code limited to particular products at all? */
export function isScoped(productIds: unknown): boolean {
  return cleanProductIds(productIds).length > 0;
}

/**
 * The part of the order this code is allowed to discount.
 *
 * An unscoped code gets the whole subtotal, exactly as before. A scoped one
 * gets the sum of the lines whose product it names — so a $139 order with one
 * $30 mojito line and a 15% code saves $4.50, not $20.85.
 */
export function eligibleSubtotal(
  lines: ScopedLine[] | undefined,
  productIds: unknown,
  subtotal: number,
  /**
   * Leave already-discounted products out.
   *
   * 🔴 A percentage code STACKS on a product sale by default, because
   * `packPrice` applies `sale_percent` first and the code then takes its cut of
   * the reduced figure. A 15% code on a 20% sale is 32% off, and nothing on any
   * screen adds those together. Off by default — stacking is the behaviour every
   * existing code has and some promotions genuinely want it — but it is one tick
   * to stop, and it is the cheapest protection against two sales colliding.
   */
  excludeSale = false,
): number {
  const ids = cleanProductIds(productIds);
  // ⚠️ The sale filter applies to an UNSCOPED code too. A blanket "15% off
  // everything" over a half-price product is exactly the collision this is for,
  // and returning the bare subtotal here would skip the filter entirely.
  if (!ids.length && !excludeSale) return subtotal;
  if (!ids.length) {
    if (!lines?.length) return subtotal;
    const full = lines.filter(l => !l.onSale).reduce((s, l) => s + (Number(l.amount) || 0), 0);
    return Math.round(full * 100) / 100;
  }
  // 🔴 No lines with a SCOPED code means nothing can be shown to qualify, so
  // the answer is zero — never the subtotal. Falling back to the order total
  // here would reinstate the exact bug: a caller that forgot to pass its lines
  // would get the code applied to everything, silently, which is how it
  // behaved for its whole life. Fail closed on the money.
  if (!lines?.length) return 0;
  const set = new Set(ids);
  const sum = lines
    .filter(l => set.has(String(l.id ?? '').trim().toLowerCase()))
    .filter(l => !(excludeSale && l.onSale))
    .reduce((s, l) => s + (Number(l.amount) || 0), 0);
  return Math.round(sum * 100) / 100;
}

/**
 * What the code takes off, given the part of the order it may touch.
 *
 * A fixed-amount code is capped at the eligible total, not the order total —
 * otherwise "$20 off mojito" would take $20 off an order containing $6 of
 * mojito and $200 of something else.
 */
export function couponSavings(
  type: string | undefined,
  value: number,
  eligible: number,
  /**
   * A hard ceiling in dollars on what this code may ever take off.
   *
   * 🔴 The blast radius of a percentage. A 15% code is $4.50 on a three-pack and
   * **$420 on a $2,800 order of Spearmint** — the same code, the same tick, two
   * orders of magnitude apart, and nothing warns anybody. A cap is what turns
   * "15% off" into a promotion with a known worst case. Ignored when blank, so
   * every existing code is unchanged.
   */
  maxDiscount?: number | null,
): number {
  if (!(eligible > 0)) return 0;
  const raw = type === 'percent'
    ? Math.round(eligible * (Number(value) / 100) * 100) / 100
    : Math.min(Number(value) || 0, eligible);
  const cap = Number(maxDiscount);
  return cap > 0 ? Math.min(raw, cap) : raw;
}
