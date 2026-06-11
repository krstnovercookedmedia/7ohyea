'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { PRODUCTS } from './products';

export interface CartItem {
  id: string;
  qty: number;
}

interface CartStore {
  items: CartItem[];
  addItem: (id: string, qty?: number) => void;
  removeItem: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  clearCart: () => void;
  cartCount: () => number;
  cartTotal: () => number;
}

export const useCart = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      addItem: (id, qty = 1) => set(state => {
        const ex = state.items.find(i => i.id === id);
        if (ex) return { items: state.items.map(i => i.id === id ? { ...i, qty: i.qty + qty } : i) };
        return { items: [...state.items, { id, qty }] };
      }),
      removeItem: (id) => set(state => ({ items: state.items.filter(i => i.id !== id) })),
      setQty: (id, qty) => set(state => ({
        items: qty <= 0
          ? state.items.filter(i => i.id !== id)
          : state.items.map(i => i.id === id ? { ...i, qty } : i),
      })),
      clearCart: () => set({ items: [] }),
      cartCount: () => get().items.reduce((s, i) => s + i.qty, 0),
      cartTotal: () => get().items.reduce((s, i) => {
        const p = PRODUCTS.find(x => x.id === i.id);
        return s + (p ? p.price * i.qty : 0);
      }, 0),
    }),
    { name: '7oh-cart' }
  )
);
