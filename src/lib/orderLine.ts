// How one ordered line reads to a human, and what it cost.
//
// 🔴 **Every surface that lists an order's items MUST come through here.** The
// receipt, the abandoned-cart email, the customer's order page and the admin's
// expanded row each wrote their own version, and on 2026-09-14 three of the four
// were wrong in the same way and a customer reported it: a 100-pack of tablets
// rendered as "× 1  $2.65" against a $238.13 total, and a 1 g powder as
// "10-pack · 10 units". That is the `trackingUrl()` failure again — one
// expression, written out four times, fixed in one of them.
//
// ⚠️ **`qty` is PACKS and `pack` is units per pack.** Both bugs came from
// reading `qty` as the thing the customer bought. It is not: someone who buys
// one 100-pack has `qty: 1, pack: 100`, and the two numbers have to be shown
// together or the line is unreadable beside its own price.
//
// ⚠️ Import-free apart from `products.ts` (itself near-import-free), because
// the account pages that render order history are client components. Same rule
// as `shippingRates.ts` / `fx.ts` / `packStock.ts`.
import { packPrice, packTierLabel, type Product } from './products';

/** A line as it is stored on an order: packs, and units per pack. */
export type OrderLineItem = { id: string; qty: number; pack?: number | null };

/** One line, ready to render. `amount` is null when the product is unknown. */
export type OrderLine = { id: string; label: string; amount: number | null };

function packsOf(qty: unknown): number {
  const n = Math.floor(Number(qty) || 0);
  return n > 0 ? n : 1;
}

function unitsPerPack(pack: unknown): number {
  const n = Math.floor(Number(pack) || 0);
  return n > 0 ? n : 1;
}

/**
 * The line's description: name, the size the customer actually picked, and how
 * many of them.
 *
 * 🔴 **The size is `packTierLabel`, which is the WORDING ON THE TILE THEY
 * CLICKED** — "100-pack" for a tablet, "1 g" for a powder. That is the whole
 * point of routing through it rather than printing the raw number: `pack: 10`
 * on a powder is one gram, not ten of anything, and "10-pack · 10 units" (what
 * the admin row said) reads as ten grams — a tenfold overstatement of what is
 * in the parcel, on the screen used to pack it.
 *
 * ⚠️ A single unit of a product sold by the item keeps the plain `name × qty`
 * form. "Berry Cherry — Single × 3" is worse than "Berry Cherry × 3", and this
 * is the common case.
 */
export function orderLineLabel(
  name: string,
  qty: number,
  pack?: number | null,
  unit?: Product['unit'],
): string {
  const packs = packsOf(qty);
  const size = unitsPerPack(pack);
  // `unit` decides on its own: a powder at pack 1 is "0.1 g", a real size, not
  // a bare item.
  if (size === 1 && !unit) return `${name} × ${packs}`;
  const sizeLabel = packTierLabel(size, unit ?? undefined);
  return packs > 1 ? `${name} — ${sizeLabel} × ${packs}` : `${name} — ${sizeLabel}`;
}

/**
 * What the line cost: the PACK price times the number of packs.
 *
 * 🔴 **Never `product.price × qty`.** `price` is the per-unit figure, so that
 * expression charges one tablet for a hundred — it is what put "$2.65" beside a
 * 100-pack on a real customer's receipt. `packPrice` is also exactly what
 * `priceOrder` sums, so a receipt built from this reconciles to its own total
 * instead of contradicting it.
 */
export function orderLineAmount(
  p: Pick<Product, 'price' | 'packPrices' | 'salePercent'>,
  qty: number,
  pack?: number | null,
): number {
  return Math.round(packPrice(p, unitsPerPack(pack)) * packsOf(qty) * 100) / 100;
}

/**
 * Both halves for every line of an order.
 *
 * ⚠️ A product missing from the catalogue keeps its line with the raw id and a
 * **null** amount rather than being dropped. An item vanishing off a receipt is
 * how a total stops adding up with nothing to explain it, and a product can be
 * retired after it was ordered — eight are switched off on purpose.
 */
export function orderLines(items: OrderLineItem[], catalog: Product[]): OrderLine[] {
  return (items || []).map(it => {
    const p = catalog.find(x => x.id === it.id);
    return {
      id: it.id,
      label: orderLineLabel(p?.name || it.id, it.qty, it.pack, p?.unit),
      amount: p ? orderLineAmount(p, it.qty, it.pack) : null,
    };
  });
}
