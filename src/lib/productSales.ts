import { packPrice, type Product } from './products';

/**
 * What each product actually sold — the breakdown `/admin` → Reports never had.
 *
 * Kyle, via the meeting notes (2026-09-25): he *"has to infer what is selling
 * from day-to-day activity unless he manually reviews data"*, and wants the top
 * and bottom performers so he can discontinue weak SKUs and rotate stock.
 * Reports already broke revenue down by source and by province; by **product**
 * — the one dimension a shop owner actually buys stock against — did not exist.
 *
 * 🔴 **THE LIST IS SEEDED FROM THE CATALOGUE, NOT FROM THE ORDERS.** That is
 * the whole design, and the obvious implementation gets it exactly backwards.
 * A product that sold NOTHING appears in no order, so a breakdown built by
 * walking orders can never show it — and "which SKUs should I drop?" is a
 * question *only* the zero rows answer. Grouping orders gives you the winners
 * and silently hides every loser.
 *
 * ⚠️ Import-free apart from `products.ts`, same rule as `orderLine.ts`: the
 * admin panel is a client component and renders this table.
 */

/** The catalogue fields this needs. Deliberately a `Pick`, so a caller cannot
 *  quietly hand over a half-built product and have it price at zero. */
export type SalesProduct =
  Pick<Product, 'id' | 'name' | 'price' | 'packPrices' | 'salePercent' | 'unit'>
  & { active?: boolean };

/** An order as the reports route selects it. */
export interface SalesOrder {
  items?: { id: string; qty: number; pack?: number | null }[] | null;
  /** What the customer was actually charged for goods, before shipping and tax. */
  subtotal?: number | null;
  /**
   * The customer's address as typed, and the key repeat buyers are counted on.
   *
   * 🔴 **`orders` stores it RAW — there is no normalised column on this table**,
   * whatever the sibling tables do. `coupon_redemptions` and `abandoned_carts`
   * each carry a `norm_email`, and naming that column here cost the whole
   * Reports tab: PostgREST rejects a select naming a column that does not
   * exist, so the query returned `null`, and the route rendered that as a
   * perfectly healthy $0 across every card. Normalising is therefore this
   * function's job, and it is done below rather than in the query.
   */
  email?: string | null;
}

export interface ProductSalesRow {
  id: string;
  name: string;
  /** False for a retired SKU that still sold inside the range. */
  active: boolean;
  /** Share of the real order subtotals — see `apportion` below. */
  revenue: number;
  /** In the PRODUCT'S OWN unit: tablets for a tablet, grams for a powder. */
  units: number;
  /** "g" for a powder, "units" otherwise. Never summed across rows. */
  unitLabel: string;
  /** Distinct orders containing this product, not lines. */
  orders: number;
  /** Distinct identifiable customers. Guest orders carry no address. */
  buyers: number;
  /** Of those, how many bought it in more than one separate order. */
  repeatBuyers: number;
}

const packsOf = (qty: unknown) => {
  const n = Math.floor(Number(qty) || 0);
  return n > 0 ? n : 1;
};
const unitsPerPack = (pack: unknown) => {
  const n = Math.floor(Number(pack) || 0);
  return n > 0 ? n : 1;
};

/**
 * How many of the thing the customer thinks they bought.
 *
 * 🔴 **A powder's quantities are stored in TENTHS OF A GRAM**, so a 1 g pouch
 * is `pack: 10`. Summing `qty × pack` raw would report that pouch as **ten**
 * of something and make a single powder order outrank a hundred tablets — the
 * same tenfold misreading that printed "10-pack · 10 units" on the admin's
 * packing screen. `unit.per` is the divisor the catalogue already carries.
 *
 * ⚠️ Which is also why the figures are **never totalled down the column**: a
 * grand total mixing 1,240 tablets with 310 grams is a number about nothing.
 */
export function unitsSold(qty: number, pack: number | null | undefined, unit: Product['unit']): number {
  const raw = packsOf(qty) * unitsPerPack(pack);
  const per = unit && Number.isFinite(unit.per) && unit.per > 0 ? unit.per : 1;
  return raw / per;
}

/**
 * Split one order's real subtotal across its lines.
 *
 * 🔑 **The weights come from today's catalogue; the TOTAL comes from the
 * order.** That matters because the order row stores `items` and one
 * `subtotal` — it does not store what each line cost. Pricing the lines from
 * today's catalogue and summing them would restate an order placed before a
 * price change or a sale, so the product column would disagree with the
 * revenue card directly above it and neither number could be trusted.
 *
 * Apportioning instead makes the column **sum to money that was really taken**,
 * and a price change since only shifts the split between lines rather than
 * inventing revenue. It is exact whenever prices have not moved, which is the
 * ordinary case.
 *
 * ⚠️ Falls back to an even split when no line prices — every product on the
 * order has been deleted from the catalogue. Zero would silently drop real
 * revenue out of the report; an even split is visibly approximate and keeps
 * the column honest about its own total.
 */
export function apportion(weights: number[], subtotal: number): number[] {
  const total = weights.reduce((s, w) => s + w, 0);
  if (!(subtotal > 0) || !weights.length) return weights.map(() => 0);
  if (!(total > 0)) return weights.map(() => subtotal / weights.length);
  return weights.map(w => (subtotal * w) / total);
}

/**
 * Build the table.
 *
 * `catalog` should be EVERY product, active and retired — `getProducts()`
 * filters to active and would hide a SKU that sold during the range and has
 * since been switched off.
 */
export function productSales(orders: SalesOrder[], catalog: SalesProduct[]): ProductSalesRow[] {
  const byId = new Map(catalog.map(p => [p.id, p]));

  // Seeded with a zero row per catalogue product — see the header. Anything
  // ordered that is no longer in the catalogue is added as it is met, so
  // deleting a product cannot erase the revenue it earned.
  const rows = new Map<string, ProductSalesRow>();
  const ensure = (id: string): ProductSalesRow => {
    const existing = rows.get(id);
    if (existing) return existing;
    const p = byId.get(id);
    const row: ProductSalesRow = {
      id,
      name: p?.name || id,
      active: p ? p.active !== false : false,
      revenue: 0, units: 0,
      unitLabel: p?.unit?.label || 'units',
      orders: 0, buyers: 0, repeatBuyers: 0,
    };
    rows.set(id, row);
    return row;
  };
  for (const p of catalog) ensure(p.id);

  // productId → customer → how many SEPARATE orders they bought it in.
  const customerOrders = new Map<string, Map<string, number>>();

  for (const o of orders) {
    const items = Array.isArray(o.items) ? o.items : [];
    if (!items.length) continue;

    // Weight per line, from today's catalogue. An unknown product weighs 0 and
    // therefore claims none of the subtotal, which is right: we cannot say what
    // it cost, and guessing would take revenue off the lines we CAN price.
    const weights = items.map(it => {
      const p = byId.get(it.id);
      return p ? packPrice(p as Product, unitsPerPack(it.pack)) * packsOf(it.qty) : 0;
    });
    const revenues = apportion(weights, Number(o.subtotal) || 0);

    // ⚠️ Per ORDER, not per line. The same product can appear twice at two pack
    // sizes, and that is one order containing it — counting lines would inflate
    // every multi-size basket and make "orders" disagree with the order count
    // on the card above.
    const seen = new Set<string>();

    items.forEach((it, i) => {
      const row = ensure(it.id);
      row.revenue += revenues[i];
      row.units += unitsSold(it.qty, it.pack, byId.get(it.id)?.unit);
      if (!seen.has(it.id)) {
        seen.add(it.id);
        row.orders += 1;
        // ⚠️ An order with no address on it cannot be told apart from any
        // other. Counted in `orders`, absent from `buyers` — inventing an
        // identity would report strangers as one person and manufacture a
        // repeat purchase that never happened.
        //
        // 🔑 Lowercased and trimmed HERE, because the column is raw: one
        // person typing their address in two casings is one customer, and
        // counting them as two understates every repeat rate on the screen.
        const who = String(o.email || '').trim().toLowerCase();
        if (who) {
          const per = customerOrders.get(it.id) || new Map<string, number>();
          per.set(who, (per.get(who) || 0) + 1);
          customerOrders.set(it.id, per);
        }
      }
    });
  }

  for (const [id, per] of customerOrders) {
    const row = rows.get(id);
    if (!row) continue;
    row.buyers = per.size;
    // 🔴 More than one ORDER, never more than one pack. Someone who buys three
    // 100-packs in a single checkout is a big basket; someone who came back next
    // month is a repeat customer, and only the second says the product is worth
    // keeping — which is the decision this column exists to inform.
    row.repeatBuyers = [...per.values()].filter(n => n > 1).length;
  }

  for (const row of rows.values()) {
    row.revenue = Math.round(row.revenue * 100) / 100;
    row.units = Math.round(row.units * 100) / 100;
  }

  // Best first; zero rows fall to the bottom on their own, which is where the
  // "what should I drop?" reading starts.
  return [...rows.values()].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
}

/** Share of a product's identifiable buyers who came back, 0–1. */
export function repeatRate(row: ProductSalesRow): number {
  return row.buyers > 0 ? row.repeatBuyers / row.buyers : 0;
}
