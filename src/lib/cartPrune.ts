// Cart lines whose product is no longer sold.
//
// A product can leave the catalogue at any time — `active = false` in /admin
// drops it from `getProducts()`, and eight are switched off deliberately today.
// A cart line pointing at one of them is a line nothing can price: `packPrice`
// has no product to read, so it contributes 0 to the subtotal while still
// counting toward the header badge.
//
// 🔴 The visible symptom is worse than a stale line. A cart holding ONLY retired
// products rendered no rows at all, a $0.00 subtotal, and an enabled "Continue
// to checkout" — a customer could walk into the address form for an order with
// nothing in it. Reported 2026-09-12 with a badge reading 2 beside a total of
// $0.00, which is exactly how it presents.
//
// ⚠️ Pure and structurally typed on purpose: `{ id: string }` rather than
// `Product`, so this can be tested without the catalogue and reused for the
// express `buyNow` line, which is a different shape from a cart item. The one
// import is `packStock.ts`, which has none of its own.
import { packSoldOut, type PackStockProduct } from './packStock';

/**
 * Anything with a product id — a cart line, a buy-now line, a product.
 *
 * `pack` is optional because a product does not have one; on a line it is the
 * chosen size, and a line that omits it is a single unit (`addItem` defaults it
 * to 1). See `packSoldOut`.
 */
export interface HasId { id: string; pack?: number }

/**
 * Split lines into those the catalogue can still price and those it cannot.
 *
 * 🔴 The caller must only pass a catalogue it KNOWS came from the database.
 * "The catalogue answered with nothing" and "the catalogue could not be reached"
 * are different facts (see `dbFallback.ts`), and treating the second as the
 * first would empty a real customer's cart during a Supabase blip — the failure
 * this codebase already fixed once for the blog. `useCart.setCatalog` enforces
 * that by refusing an empty list outright, so the guard is a property of the
 * store rather than a rule each call site has to remember.
 */
export function partitionAvailable<T extends HasId>(
  lines: T[] | null | undefined,
  catalog: (HasId & PackStockProduct)[] | null | undefined,
): { kept: T[]; removed: T[] } {
  const kept: T[] = [];
  const removed: T[] = [];
  const byId = new Map<string, HasId & PackStockProduct>();
  for (const p of catalog ?? []) if (p?.id) byId.set(p.id, p);
  for (const line of lines ?? []) {
    const p = line ? byId.get(line.id) : undefined;
    // 🔴 Two ways a line stops being sellable, and the second was added when
    // pack sizes became individually markable: the product left the catalogue,
    // or the SIZE this line names was taken off sale. Both leave a line the
    // checkout will refuse — `priceOrder` returns a 400 for a sold-out pack —
    // so both have to be pruned here, or the customer meets the refusal at the
    // till with the cart still showing the item and nothing explaining it.
    const sellable = !!p && !packSoldOut(p, line.pack);
    (sellable ? kept : removed).push(line);
  }
  return { kept, removed };
}

/**
 * How the removal is described to the customer.
 *
 * Said out loud rather than done silently. An item vanishing from a cart with no
 * explanation reads as the site having lost it — the customer re-adds it, or
 * assumes the whole basket is unreliable. Naming it as a deliberate removal is
 * the difference between a fault and a fact.
 */
export function removedNotice(n: number): string {
  if (n <= 0) return '';
  return n === 1
    ? 'We removed 1 item from your cart — it is no longer available.'
    : `We removed ${n} items from your cart — they are no longer available.`;
}
