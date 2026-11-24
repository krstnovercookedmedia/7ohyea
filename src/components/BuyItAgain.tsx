'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useCart } from '@/lib/cart';
import { PRODUCTS, unitPrice } from '@/lib/products';
import type { Product } from '@/lib/products';
import AnimateIn from './AnimateIn';
import { fetchWithTimeout } from '@/lib/fetchTimeout';

type OrderItem = { id: string; qty: number; pack?: number };

// Shown only to signed-in customers who have ordered before: their previously
// purchased products, plus a whole-last-order reorder.
//
// 🔴 THE TILES ARE BROWSE-ONLY. There is no add-to-cart here, and that is the
// same rule `ProductCard` has carried since 2026-09-06 — this component is a
// SECOND product grid with its own markup, and it was never swept when the
// first one was. The bug that survived here is the one that rule exists to
// prevent, reported live by Kyle on 2026-11-24 against `ORD-MWTR4W9P`:
//
//   `add(id)` called `addItem(id)` with no pack, and `addItem`'s pack
//   DEFAULTS TO 1. On a tablet that is one tablet and merely presumptuous. On
//   a powder `pack` is TENTHS OF A GRAM, so it silently added 0.1 g — and
//   `powder-7oh-81` does not sell 0.1 g at all: its ladder is
//   {5,10,20,30,50,100} and its own copy reads "Sold by weight · from 0.5 g".
//   So the line was a size the product does not offer, priced by
//   `packPrice`'s `qty × price` fallback, from a button whose figure was the
//   per-0.1 g rate.
//
// Every product here is sold by a size chosen on its own page, so a tile can
// only ever add a quantity the customer never picked at a price that is not
// the one beside the button. **Do not reinstate an add button without a pack
// picker beside it** — the same sentence `ProductCard` carries.
//
// ⚠️ `reorderLast` is NOT the same thing and stays: it replays stored order
// lines, which carry their own `pack`, so it reorders what was really bought.
export default function BuyItAgain() {
  const router = useRouter();
  const [ids, setIds] = useState<string[]>([]);
  const [lastItems, setLastItems] = useState<OrderItem[]>([]);
  const [reordering, setReordering] = useState(false);
  const [catalog, setCatalog] = useState<Product[]>(PRODUCTS);
  const addItem = useCart(s => s.addItem);
  const clearCart = useCart(s => s.clearCart);

  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setCatalog(d.products); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      const email = session?.user?.email;
      if (!email) return;
      const { data } = await supabase.from('orders')
        .select('items, created_at').eq('email', email)
        .order('created_at', { ascending: false }).limit(20);
      if (!alive || !data) return;
      const seen: string[] = [];
      for (const o of data) {
        for (const it of (o.items || []) as { id: string }[]) {
          if (it?.id && !seen.includes(it.id) && catalog.some(p => p.id === it.id)) seen.push(it.id);
        }
      }
      setIds(seen.slice(0, 6));
      const first = (data[0]?.items || []) as OrderItem[];
      setLastItems(first.filter(it => catalog.some(p => p.id === it.id)));
    });
    return () => { alive = false; };
  }, [catalog]);

  const reorderLast = () => {
    if (!lastItems.length) return;
    setReordering(true);
    clearCart();
    lastItems.forEach(it => addItem(it.id, it.qty || 1, it.pack || 1));
    setTimeout(() => router.push('/cart?checkout=1'), 80);
  };

  if (ids.length === 0) return null;
  const products = ids.map(id => catalog.find(p => p.id === id)).filter(Boolean) as typeof catalog;

  return (
    <section className="wrap" style={{ paddingTop: 48, paddingBottom: 10 }}>
      <AnimateIn>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 22, gap: 16, flexWrap: 'wrap' }}>
          <div>
            <span className="eyebrow" style={{ marginBottom: 10, display: 'inline-block' }}>Welcome back</span>
            <h2 className="display" style={{ fontSize: 28 }}>Buy it again</h2>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {lastItems.length > 0 && (
              <button className="btn btn-sm" style={{ background: 'var(--forest)', color: '#fff', fontWeight: 700 }} onClick={reorderLast} disabled={reordering}>
                {reordering ? 'Adding…' : '↻ Reorder last order'}
              </button>
            )}
            <Link href="/account" className="btn btn-ghost btn-sm">Your orders →</Link>
          </div>
        </div>
      </AnimateIn>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 16 }}>
        {products.map((p, i) => (
          <AnimateIn key={p.id} delay={(Math.min(i + 1, 5)) as 1 | 2 | 3 | 4 | 5}>
            <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
              <Link href={`/product/${p.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className={`ph ${p.tone}`} style={{ borderRadius: 10, aspectRatio: '1 / 1', position: 'relative', overflow: 'hidden', marginBottom: 10 }}>
                  {p.img
                    ? <Image src={p.img} alt={p.name} fill sizes="180px" style={{ objectFit: 'cover' }} />
                    : <div className="ph-mark"><span>7OH</span></div>}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.35, marginBottom: 4, minHeight: 36 }}>{p.name}</div>
                {/* `unitPrice`, never `p.price` — a percentage sale prices the
                    whole product down, and the raw column is the pre-sale
                    figure, so the tile would advertise a price the buy screen
                    does not honour. Same reason `ProductCard` reads it. */}
                <div style={{ fontWeight: 700, fontFamily: 'var(--display)', fontSize: 15 }}>${unitPrice(p).toFixed(2)}</div>
              </Link>
              {/* Browse-only, like `ProductCard` — see the note at the top of
                  this file. It names the product, because "View details"
                  repeated down a grid of near-identical tablets says nothing
                  about which one. */}
              <Link
                href={`/product/${p.id}`}
                className="btn btn-sm"
                style={{ marginTop: 'auto', background: 'var(--forest)', color: '#fff', fontWeight: 700, textAlign: 'center', textDecoration: 'none' }}
                aria-label={`View details for ${p.name}`}
              >
                View details
              </Link>
            </div>
          </AnimateIn>
        ))}
      </div>
    </section>
  );
}
