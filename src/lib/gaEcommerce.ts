import { packPrice, packTierLabel, STRENGTHS } from './products';
import type { Product } from './products';

/**
 * GA4 ecommerce events, in the BROWSER. The server half — `purchase` and
 * `refund` — lives in `gaPurchase.ts`, and the split is the design.
 *
 * Andrew's brief, 2026-10-20: nothing had reached GA4's Monetization reports
 * since the cutover, because only automatic events (page_view, scroll) were
 * sent. The old Wix store sent these on its own.
 *
 * 🔴 **No `purchase` is ever fired from here, for ANY payment method.** The
 * brief assumed card orders are paid at checkout. They are not: every method,
 * card included, places the order first as `pending` and the customer then pays
 * on Square's hosted page (or by e-Transfer / crypto). Nothing is charged at the
 * moment `/api/orders` answers, so a browser purchase there would count every
 * abandoned Square tab as revenue. The sale happens when the order is marked
 * PAID in /admin, and that is where `gaPurchase.ts` sends it.
 *
 * 🔑 **One item per CART LINE: `price` is the PACK price, `quantity` the
 * number of packs.** A line is `qty` packs of `pack` units, and the pack price
 * is what the customer clicked — so `price × quantity` sums to the subtotal on
 * screen, and the item reconciles to the event's `value`. Per-unit price × pack
 * count is the receipt bug `orderLine.ts` exists to end. The size goes in
 * `item_variant` ("100-pack", "1 g") so GA can still say which size sells.
 *
 * ⚠️ **No personal data, ever** — ids, names of products, money. Never an
 * email, a name, a phone or a street.
 *
 * ⚠️ Client-safe: imports `products.ts` only, which is itself import-free
 * apart from `packStock.ts`.
 */

export interface GaItem {
  item_id: string;
  item_name: string;
  item_category: 'Tablets' | 'Powder';
  item_category2?: string;
  item_variant: string;
  price: number;
  quantity: number;
}

export type GaLine = { id: string; qty: number; pack?: number | null };

const round2 = (n: number) => Math.round(n * 100) / 100;

export function gaItem(p: Product, pack: number | null | undefined, qty: number): GaItem {
  const size = pack && pack > 0 ? pack : 1;
  const strength = STRENGTHS[p.strength]?.label;
  return {
    item_id: p.id,
    item_name: p.name.trim(),
    item_category: p.cat === 'powder' ? 'Powder' : 'Tablets',
    ...(strength && p.cat !== 'powder' ? { item_category2: strength } : {}),
    item_variant: packTierLabel(size, p.unit),
    price: round2(packPrice(p, size)),
    quantity: qty > 0 ? qty : 1,
  };
}

/** Lines the catalogue can price. An unknown id is dropped, never sent at $0. */
export function gaItems(lines: GaLine[], catalog: Product[]): GaItem[] {
  const out: GaItem[] = [];
  for (const l of lines || []) {
    const p = catalog.find(x => x.id === l.id);
    if (p) out.push(gaItem(p, l.pack, l.qty));
  }
  return out;
}

export function gaValue(items: GaItem[]): number {
  return round2(items.reduce((s, i) => s + i.price * i.quantity, 0));
}

/** The three methods, in the names GA reports will show. */
export function gaPaymentType(method: string | null | undefined): string {
  if (method === 'card') return 'card';
  if (method === 'crypto') return 'crypto';
  return 'interac_etransfer';
}

// ── Sending ────────────────────────────────────────────────────────────────

type Gtag = (...a: unknown[]) => void;
const getGtag = (): Gtag | null => {
  const g = (globalThis as { gtag?: Gtag }).gtag;
  return typeof g === 'function' ? g : null;
};

/**
 * 🔴 Queued until `gtag` exists, because otherwise the first events of a page
 * load are LOST. The bootstrap is `afterInteractive`, so it runs after
 * hydration — and `view_item` / `view_cart` fire from mount effects, which run
 * during it. Sent bare they would find no `gtag` and vanish, on exactly the
 * page views that matter. The queue flushes as soon as the bootstrap lands and
 * gives up after `QUEUE_MAX_MS` — on a page where GA is not loaded at all
 * (blocked, preview, /admin) the events are simply dropped, as before.
 */
const QUEUE_MAX_MS = 10_000;
const pending: [string, Record<string, unknown>][] = [];
let polling = false;

function flush() {
  const g = getGtag();
  if (!g) return false;
  while (pending.length) {
    const [name, params] = pending.shift()!;
    try { g('event', name, params); } catch { /* never break the action being counted */ }
  }
  return true;
}

export function sendGa(name: string, params: Record<string, unknown>) {
  try {
    pending.push([name, params]);
    if (flush() || polling || typeof window === 'undefined') return;
    polling = true;
    const started = Date.now();
    const tick = () => {
      if (flush() || Date.now() - started > QUEUE_MAX_MS) { polling = false; pending.length = 0; return; }
      setTimeout(tick, 250);
    };
    setTimeout(tick, 250);
  } catch { /* analytics must never throw into a click handler */ }
}

function withItems(name: string, items: GaItem[], extra: Record<string, unknown> = {}) {
  if (!items.length) return;
  sendGa(name, { currency: 'CAD', value: gaValue(items), items, ...extra });
}

export const ecommerce = {
  viewItemList: (products: Product[], listName: string) =>
    // GA4 accepts up to 200 items; the shop is 25.
    withItems('view_item_list', products.slice(0, 200).map(p => gaItem(p, 1, 1)), {
      item_list_id: listName, item_list_name: listName,
    }),
  viewItem: (p: Product, pack: number) => withItems('view_item', [gaItem(p, pack, 1)]),
  addToCart: (p: Product, pack: number, qty: number) => withItems('add_to_cart', [gaItem(p, pack, qty)]),
  removeFromCart: (p: Product, pack: number | undefined, qty: number) =>
    withItems('remove_from_cart', [gaItem(p, pack, qty)]),
  viewCart: (lines: GaLine[], catalog: Product[]) => withItems('view_cart', gaItems(lines, catalog)),
  beginCheckout: (lines: GaLine[], catalog: Product[], coupon?: string) =>
    withItems('begin_checkout', gaItems(lines, catalog), coupon ? { coupon } : {}),
  addShippingInfo: (lines: GaLine[], catalog: Product[], tier: string) =>
    withItems('add_shipping_info', gaItems(lines, catalog), { shipping_tier: tier }),
  addPaymentInfo: (lines: GaLine[], catalog: Product[], method: string, coupon?: string) =>
    withItems('add_payment_info', gaItems(lines, catalog), {
      payment_type: gaPaymentType(method), ...(coupon ? { coupon } : {}),
    }),
};
