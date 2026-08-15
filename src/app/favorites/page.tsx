'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import ProductCard from '@/components/ProductCard';
import { PRODUCTS } from '@/lib/products';
import type { Product } from '@/lib/products';
import { useFavorites, useHydrated } from '@/lib/favorites';
import { supabase } from '@/lib/supabase';
import { fetchWithTimeout } from '@/lib/fetchTimeout';

export default function FavoritesPage() {
  const ids = useFavorites(s => s.ids);
  const clear = useFavorites(s => s.clear);
  const hydrated = useHydrated();
  // Seeded from the built-in catalogue so the page renders immediately and
  // still works if /api/products is down — same pattern as /shop.
  const [products, setProducts] = useState<Product[]>(PRODUCTS);
  // Where the list actually lives differs by sign-in state, and the page says so
  // rather than asserting one of them. Telling a signed-in customer their saves
  // are "on this device" would undersell the account; telling a guest they are
  // in an account would be false.
  const syncedFor = useFavorites(s => s.syncedFor);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data?.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(!!session));
    return () => (sub as { subscription?: { unsubscribe?: () => void } })?.subscription?.unsubscribe?.();
  }, []);

  const onAccount = signedIn && !!syncedFor;

  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setProducts(d.products); })
      .catch(() => { /* built-in catalogue is a fine fallback here */ });
  }, []);

  // Ordered by the saved list, not the catalogue: newest save first is the
  // order the store keeps, and re-sorting by catalogue order would lose it.
  // Ids with no matching product are dropped rather than rendered as a gap —
  // a product can be retired after someone saved it.
  const saved = ids.map(id => products.find(p => p.id === id)).filter((p): p is Product => !!p);

  return (
    <div className="rise">
      <section style={{ background: 'var(--card)', borderBottom: '1px solid var(--line)' }}>
        <div className="wrap" style={{ padding: '44px 32px 40px' }}>
          <span className="eyebrow" style={{ marginBottom: 14 }}>Saved</span>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
            <h1 className="display" style={{ fontSize: 40, maxWidth: 520 }}>Your saved products</h1>
            {hydrated && saved.length > 0 && (
              <button className="btn btn-ghost btn-sm" onClick={clear}>Clear all</button>
            )}
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: '40px 32px 72px' }}>
        {/* Nothing is rendered until the persisted list has rehydrated —
            otherwise the empty state flashes for anyone who has saved items. */}
        {!hydrated ? null : saved.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '56px 20px', color: 'var(--ink-3)' }}>
            <p style={{ fontSize: 15, marginBottom: 6 }}>You haven&apos;t saved anything yet.</p>
            <p style={{ fontSize: 13.5, marginBottom: 22 }}>
              Tap the heart on any product to keep it here.{' '}
              {onAccount
                ? 'Saved products stay with your account, on every device you sign in on.'
                : 'Saved items stay on this device — sign in and they follow you to the next one.'}
            </p>
            <Link href="/shop" className="btn btn-primary">Browse the shop</Link>
          </div>
        ) : (
          <>
            <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 20 }}>
              {saved.length} saved {saved.length === 1 ? 'product' : 'products'} · {onAccount ? 'saved to your account' : 'kept on this device'}
            </p>
            {/* Same grid as /shop — `shop-grid` carries the mobile column rules. */}
            <div className="shop-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 22 }}>
              {saved.map(p => <ProductCard key={p.id} p={p} href={`/product/${p.id}`} />)}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
