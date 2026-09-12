'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { PRODUCTS, packPrice } from './products';
import type { Product } from './products';
import { partitionAvailable } from './cartPrune';

export interface CartItem {
  id: string;
  qty: number;
  pack?: number; // tier size (units per pack); undefined/1 = single
}

// A cart line is unique per (product, pack tier), so a 10-pack and a 30-pack
// of the same product are separate lines.
const sameLine = (i: CartItem, id: string, pack: number) => i.id === id && (i.pack ?? 1) === pack;

interface CartStore {
  items: CartItem[];
  /**
   * A single-item express purchase, kept OUT of `items`.
   *
   * "Buy it now" used to call addItem() and navigate to checkout, so it bought
   * whatever was already in the cart as well — the opposite of what the control
   * says. Replacing the cart instead would be worse: it would silently discard
   * a basket someone had spent time building.
   *
   * So it is a separate line. The cart survives untouched, the express checkout
   * prices and submits only this, and the header badge keeps showing the real
   * cart because cartCount()/cartTotal() still read `items`.
   *
   * Persisted, so a refresh on the checkout step doesn't drop back to the cart.
   */
  buyNow: CartItem | null;
  catalog: Product[]; // live DB prices, kept fresh by <CatalogSync/> in the root layout
  /**
   * Adopt a live catalogue — and drop any cart line it can no longer price.
   *
   * 🔴 Refuses an empty or missing list, and that refusal is the safety
   * property rather than tidiness. An empty payload means the database could
   * not be read, not that the shop sold out; pruning against it would empty
   * every customer's cart during an outage. Same distinction as `dbFallback.ts`
   * — "answered with nothing" is not "could not be asked".
   */
  setCatalog: (products: Product[]) => void;
  /**
   * How many lines the last `setCatalog` removed, for the cart to explain.
   *
   * Deliberately NOT persisted (see `partialize`): it describes one moment, and
   * a notice that survived a reload would keep telling someone about a removal
   * that already happened.
   */
  removedUnavailable: number;
  clearRemovedNotice: () => void;
  addItem: (id: string, qty?: number, pack?: number) => void;
  removeItem: (id: string, pack?: number) => void;
  setQty: (id: string, qty: number, pack?: number) => void;
  clearCart: () => void;
  startBuyNow: (id: string, qty?: number, pack?: number) => void;
  clearBuyNow: () => void;
  cartCount: () => number;
  cartTotal: () => number;
  /** Priced total for any set of lines — the cart's, or the buy-now line. */
  totalFor: (lines: CartItem[]) => number;
}

export const useCart = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      buyNow: null,
      catalog: PRODUCTS,
      removedUnavailable: 0,
      clearRemovedNotice: () => set({ removedUnavailable: 0 }),
      setCatalog: (products) => set(state => {
        // An empty list is "the database could not be read". Keep what we have
        // and prune nothing — see the note on the interface.
        if (!Array.isArray(products) || products.length === 0) return {};
        const { kept, removed } = partitionAvailable(state.items, products);
        // The express line is pruned too. It bypasses `items` entirely, so a
        // retired product left there is a "Buy it now" that walks the customer
        // into the address form for a $0.00 order — the same fault as the cart,
        // on the path that skips the cart.
        // 🔴 Through the SAME partitionAvailable, not a second id comparison.
        // It used to be `!products.some(p => p.id === buyNow.id)`, which was
        // equivalent while "unavailable" meant only "the product is gone" — and
        // stopped being equivalent the moment a pack size could be taken off
        // sale on its own. A duplicated rule that the two paths can disagree
        // about is the shape this codebase has already paid for twice
        // (`trackingUrl`, the two `inStock` expressions).
        const buyNowGone = state.buyNow ? partitionAvailable([state.buyNow], products).removed.length > 0 : false;
        return {
          catalog: products,
          items: removed.length ? kept : state.items,
          buyNow: buyNowGone ? null : state.buyNow,
          removedUnavailable: removed.length + (buyNowGone ? 1 : 0),
        };
      }),
      addItem: (id, qty = 1, pack = 1) => set(state => {
        const ex = state.items.find(i => sameLine(i, id, pack));
        if (ex) return { items: state.items.map(i => i === ex ? { ...i, qty: i.qty + qty } : i) };
        return { items: [...state.items, { id, qty, pack }] };
      }),
      removeItem: (id, pack = 1) => set(state => ({ items: state.items.filter(i => !sameLine(i, id, pack)) })),
      setQty: (id, qty, pack = 1) => set(state => ({
        items: qty <= 0
          ? state.items.filter(i => !sameLine(i, id, pack))
          : state.items.map(i => sameLine(i, id, pack) ? { ...i, qty } : i),
      })),
      clearCart: () => set({ items: [] }),
      startBuyNow: (id, qty = 1, pack = 1) => set({ buyNow: { id, qty, pack } }),
      clearBuyNow: () => set({ buyNow: null }),
      // Deliberately over `items` only. The header and bottom-nav badges read
      // these, and an express purchase in flight must not make the cart badge
      // claim an item the customer never put there.
      cartCount: () => get().items.reduce((s, i) => s + i.qty, 0),
      cartTotal: () => get().totalFor(get().items),
      totalFor: (lines) => lines.reduce((s, i) => {
        const p = get().catalog.find(x => x.id === i.id);
        return s + (p ? packPrice(p, i.pack ?? 1) * i.qty : 0);
      }, 0),
    }),
    { name: '7oh-cart', partialize: (state) => ({ items: state.items, buyNow: state.buyNow }) }
  )
);
