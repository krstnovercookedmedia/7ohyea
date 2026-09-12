// Pack sizes the owner has marked unavailable, per product.
//
// Whole-product out-of-stock already existed two ways — `products.stock` at 0,
// and `active = false` in /admin — and neither can say "the 10-pack is gone but
// the 5-pack is fine", which is the ordinary case when one size runs out first.
//
// 🔴 THIS IS A LIST, NOT A COUNT, and that is deliberate. `stock` is inventory
// arithmetic: the `reserve_stock` RPC decrements it under a row lock, and it is
// denominated in UNITS, so a per-pack count would need its own reservation path
// and its own race. This is a much smaller thing — the owner saying "don't sell
// this size for now" — so it is a flag the owner sets and clears by hand, and it
// touches no reservation at all. The two compose: a product can be marked sold
// out at 200 while `stock` still governs how many units exist.
//
// ⚠️ Import-free on purpose. The product page, the pack picker, `ProductCard`
// and the cart store all read this, and they are client components — the same
// rule as `shippingRates.ts`, `shipServices.ts` and `fx.ts`. Pulling anything
// server-side in here ships it to every visitor. Pinned by a test.

/** Just enough of a product to answer "is this size sellable?". */
export interface PackStockProduct {
  soldOutPacks?: number[] | null;
}

/**
 * A stored list of sold-out pack quantities, cleaned.
 *
 * Same treatment and the same bounds as `cleanPackPrices`, and for the same
 * reason: the value arrives from a database column that is editable in /admin,
 * so it is attacker-adjacent even though only an admin can write it. Anything
 * that is not a whole quantity between 1 and 1000 is dropped.
 *
 * 🔴 A dropped entry fails OPEN — the size stays on sale. That is the right
 * direction here even though it is the permissive one: the alternative is a
 * malformed row silently taking a product off the shelf, which is a loss of
 * revenue nobody would ever trace back to this function. A size wrongly left on
 * sale is visible the moment someone orders it.
 *
 * Deduped and sorted so two lists that mean the same thing compare equal —
 * the admin writes this back on every save, and an unsorted list would make a
 * no-op edit look like a change.
 */
export function cleanSoldOutPacks(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<number>();
  for (const v of raw) {
    const qty = Number(v);
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) continue;
    out.add(qty);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * Is this pack size marked unavailable?
 *
 * `qty` undefined means a line that carries no pack, which everything here
 * treats as a single unit — `addItem` defaults `pack` to 1 and `priceOrder`
 * destructures `pack = 1`. Answering anything else would let a sold-out single
 * through on the one line shape that omits the field.
 */
export function packSoldOut(p: PackStockProduct | null | undefined, qty?: number | null): boolean {
  if (!p) return false;
  const want = qty === undefined || qty === null ? 1 : Number(qty);
  if (!Number.isFinite(want)) return false;
  return cleanSoldOutPacks(p.soldOutPacks).includes(want);
}

/**
 * Is every one of these quantities sold out?
 *
 * The tier list is passed in rather than derived, because deriving it needs
 * `packTiersFor` and this file must not import `products.ts` — that would be a
 * cycle, since `products.ts` imports this. The caller already has the tiers.
 *
 * An empty list is NOT "everything is sold out". A product with no tiers is one
 * that is not sold in packs at all, and reporting it as unavailable would take
 * every single-unit product off the shelf.
 */
export function allPacksSoldOut(p: PackStockProduct, tierQtys: number[]): boolean {
  if (!tierQtys.length) return false;
  return tierQtys.every(q => packSoldOut(p, q));
}
