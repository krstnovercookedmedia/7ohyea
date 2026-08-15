'use client';

import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Saved products, stored on the device.
 *
 * Deliberately not account-backed: favouriting has to work for a browsing guest,
 * and gating it behind a login turns a one-tap action into a signup flow at the
 * exact moment someone is still deciding. The cost is that the list doesn't
 * follow them to another device. If that becomes worth fixing, the upgrade is to
 * sync this array on login and merge — the shape here is just product ids, which
 * is why it stays a plain string[].
 *
 * Ids only, never product objects: prices, names and images all change, and a
 * snapshot taken whenever someone tapped a heart would go stale silently. The
 * catalogue is the source of truth; this is a set of pointers into it.
 */
interface FavoritesStore {
  ids: string[];
  /**
   * The account id this device has already merged its guest saves into, or null.
   *
   * Persisted, and that is the point: it's what makes the guest-list adoption
   * happen exactly once. Held in memory it would reset on every reload, and the
   * merge would run again each time — which quietly resurrects anything the
   * customer removed on another device, forever. See mergeIds in favoritesSync.
   */
  syncedFor: string | null;
  toggle: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
  /** Replace the list wholesale — used by the account sync, not by the UI. */
  setAll: (ids: string[], syncedFor?: string | null) => void;
  /**
   * Forget this device's list on sign-out. The list belonged to the account and
   * is safe in it; leaving it behind would show one person's saved products to
   * whoever signs in next on a shared device, and — worse — the next account's
   * first sync would adopt them as its own.
   */
  signedOut: () => void;
}

export const useFavorites = create<FavoritesStore>()(
  persist(
    (set) => ({
      ids: [],
      syncedFor: null,
      // Newest first: the list reads as "what I was just looking at", and
      // appending would bury a fresh save under everything older.
      toggle: (id) => set(s => ({
        ids: s.ids.includes(id) ? s.ids.filter(x => x !== id) : [id, ...s.ids],
      })),
      remove: (id) => set(s => ({ ids: s.ids.filter(x => x !== id) })),
      clear: () => set({ ids: [] }),
      setAll: (ids, syncedFor) => set(s => ({ ids, syncedFor: syncedFor === undefined ? s.syncedFor : syncedFor })),
      signedOut: () => set({ ids: [], syncedFor: null }),
    }),
    { name: '7ohyea-favorites' },
  ),
);

/**
 * Whether `id` is saved, and false until the store has rehydrated.
 *
 * Persisted state doesn't exist during SSR or on the first client render, so
 * reading `ids` directly renders a filled heart one frame after an empty one,
 * and React logs a hydration mismatch. Every consumer needs the same mount flag,
 * so it lives here once rather than being re-derived in each component.
 */
export function useIsFavorite(id: string): { saved: boolean; ready: boolean } {
  const ids = useFavorites(s => s.ids);
  const ready = useHydrated();
  return { saved: ready && ids.includes(id), ready };
}

/** True once the client has mounted and persisted state is trustworthy. */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  return hydrated;
}
