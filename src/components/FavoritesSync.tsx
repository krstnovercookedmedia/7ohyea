'use client';

import { useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { useFavorites, useHydrated } from '@/lib/favorites';
import { sameIds } from '@/lib/favoritesSync';
import { fetchWithTimeout } from '@/lib/fetchTimeout';

/**
 * Keeps the device's saved list and the signed-in account's list in step.
 *
 * Mounted once in ClientWrapper, alongside CatalogSync, because a heart can be
 * tapped from a product card, a product page or the buy row — anywhere in the
 * shop. Wiring the sync into the button instead would mean every future place
 * that saves a product has to remember to do it.
 *
 * The device store stays the source of truth for what's on screen: the heart
 * fills the instant it's tapped, offline and for guests alike, and this pushes
 * the result to the account in the background. Nothing here can make saving
 * fail — a network error leaves the local save intact and the next change
 * re-pushes the whole list, so the account converges without a retry queue.
 */
export default function FavoritesSync() {
  const hydrated = useHydrated();
  const ids = useFavorites(s => s.ids);
  const syncedFor = useFavorites(s => s.syncedFor);
  const setAll = useFavorites(s => s.setAll);
  const signedOut = useFavorites(s => s.signedOut);

  // The access token for the current session, or null. Held in a ref so the
  // push effect below doesn't re-run on every auth refresh (Supabase rotates
  // the token hourly, which would otherwise fire a pointless PUT each time).
  const token = useRef<string | null>(null);
  // What we last sent, so an unchanged list isn't re-sent. Without this the
  // pull's own setAll() would trip the push effect and echo straight back.
  const pushed = useRef<string[] | null>(null);

  // --- pull: adopt on first sign-in, mirror the account afterwards -----------
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;

    const sync = async (accessToken: string | null, userId: string | null) => {
      token.current = accessToken;
      if (!accessToken || !userId) return;

      // First sync for this account on this device sends the local list to be
      // merged in — that's the guest's saves being adopted. Every sync after
      // sends nothing and takes the account's list as-is, because union-forever
      // can never express a removal. See mergeIds.
      const first = syncedFor !== userId;
      try {
        const res = await fetchWithTimeout('/api/favorites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(first ? { token: accessToken, ids } : { token: accessToken }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data?.signedIn || !Array.isArray(data.ids)) return;
        pushed.current = data.ids;
        setAll(data.ids, userId);
      } catch {
        // Offline, or the table isn't migrated yet. The device list is
        // untouched and still works; the next change tries again.
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      const session = data?.session ?? null;
      void sync(session?.access_token ?? null, session?.user?.id ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      const s = session as { access_token?: string; user?: { id?: string } } | null;
      if (event === 'SIGNED_OUT') {
        token.current = null;
        pushed.current = null;
        signedOut();
        return;
      }
      void sync(s?.access_token ?? null, s?.user?.id ?? null);
    });

    return () => {
      cancelled = true;
      (listener as { subscription?: { unsubscribe?: () => void } })?.subscription?.unsubscribe?.();
    };
    // `ids` is read inside but deliberately not a dependency: this effect is the
    // pull, and re-running it on every save would re-fetch the account list
    // mid-edit and fight the push below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, syncedFor, setAll, signedOut]);

  // --- push: the account mirrors the last thing this device did -------------
  useEffect(() => {
    if (!hydrated || !token.current || !syncedFor) return;
    if (pushed.current && sameIds(pushed.current, ids)) return;
    pushed.current = ids;
    void fetchWithTimeout('/api/favorites', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token.current, ids }),
    }).catch(() => {
      // Let the next change re-send. The whole list goes every time, so a lost
      // push costs nothing once another one lands.
      pushed.current = null;
    });
  }, [hydrated, ids, syncedFor]);

  return null;
}
