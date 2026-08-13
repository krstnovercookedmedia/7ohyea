'use client';
import { create } from 'zustand';

/**
 * Shared chrome state.
 *
 * Exists for one reason: the mobile navigation sheet is *opened* from the bottom
 * tab bar but *rendered* by Header. Keeping the flag in Header as local state
 * would mean either duplicating the sheet in both components — two link lists to
 * keep in sync, and two things that can be open at once — or threading a
 * callback through the layout. A three-line store is the smaller cost.
 *
 * Not persisted. A menu that reopens itself on the next page load is a bug.
 */
interface UiStore {
  navOpen: boolean;
  setNavOpen: (open: boolean) => void;
  toggleNav: () => void;
}

export const useUi = create<UiStore>(set => ({
  navOpen: false,
  setNavOpen: open => set({ navOpen: open }),
  toggleNav: () => set(s => ({ navOpen: !s.navOpen })),
}));
