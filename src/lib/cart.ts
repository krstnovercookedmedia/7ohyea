'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { PRODUCTS, packPrice } from './products';
import type { Product } from './products';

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
  catalog: Product[]; // live DB prices, kept fresh by <CatalogSync/> in the root layout
  setCatalog: (products: Product[]) => void;
  addItem: (id: string, qty?: number, pack?: number) => void;
  removeItem: (id: string, pack?: number) => void;
  setQty: (id: string, qty: number, pack?: number) => void;
  clearCart: () => void;
  cartCount: () => number;
  cartTotal: () => number;
}

export const useCart = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      catalog: PRODUCTS,
      setCatalog: (products) => set({ catalog: products }),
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
      cartCount: () => get().items.reduce((s, i) => s + i.qty, 0),
      cartTotal: () => get().items.reduce((s, i) => {
        const p = get().catalog.find(x => x.id === i.id);
        return s + (p ? packPrice(p.price, i.pack ?? 1) * i.qty : 0);
      }, 0),
    }),
    { name: '7oh-cart', partialize: (state) => ({ items: state.items }) }
  )
);
