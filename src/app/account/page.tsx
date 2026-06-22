'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useCart } from '@/lib/cart';
import { PRODUCTS } from '@/lib/products';
import ErrorBoundary from '@/components/ErrorBoundary';
import { SkeletonOrderRow } from '@/components/Skeleton';
import type { User } from '@supabase/supabase-js';

interface Order {
  id: string;
  order_number: string;
  total: number;
  payment_method: string;
  payment_status: string;
  fulfillment_status: string;
  created_at: string;
  items: { id: string; qty: number }[];
}

export default function AccountPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [reordering, setReordering] = useState<string | null>(null);
  const addItem = useCart(s => s.addItem);
  const clearCart = useCart(s => s.clearCart);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { router.push('/account/login'); return; }
      setUser(session.user);
      supabase
        .from('orders')
        .select('*')
        .eq('email', session.user.email)
        .order('created_at', { ascending: false })
        .then(({ data }) => { setOrders(data || []); setLoading(false); });
    });
  }, [router]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push('/');
  };

  const handleReorder = (order: Order) => {
    setReordering(order.id);
    clearCart();
    order.items.forEach(item => {
      if (PRODUCTS.find(p => p.id === item.id)) addItem(item.id, item.qty);
    });
    setTimeout(() => router.push('/cart?checkout=1'), 80);
  };

  if (loading) return (
    <div className="wrap" style={{ padding: '60px 32px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 48 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SkeletonOrderRow />
          <div style={{ width: 200, height: 36 }} className="skeleton" />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {Array.from({ length: 3 }).map((_, i) => <SkeletonOrderRow key={i} />)}
      </div>
    </div>
  );

  return (
    <ErrorBoundary>
    <div className="wrap" style={{ padding: '60px 32px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 48, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <p className="eyebrow" style={{ marginBottom: 8 }}>Account</p>
          <h1 className="display" style={{ fontSize: 'clamp(1.8rem, 4vw, 2.5rem)', fontWeight: 700 }}>
            {user?.user_metadata?.full_name || user?.email}
          </h1>
        </div>
        <button onClick={handleSignOut} className="btn btn-ghost" style={{ fontSize: 14 }}>Sign out</button>
      </div>

      <h2 style={{ fontSize: 11, fontWeight: 700, marginBottom: 20, fontFamily: 'var(--mono)', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>Order history</h2>

      {orders.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--ink-3)' }}>
          <p style={{ marginBottom: 20 }}>No orders yet.</p>
          <Link href="/shop" className="btn btn-primary">Shop now</Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {orders.map(order => {
            const orderProducts = order.items
              .map(item => ({ ...item, product: PRODUCTS.find(p => p.id === item.id) }))
              .filter(x => x.product);

            return (
              <div key={order.id} className="card" style={{ padding: '20px 24px' }}>
                {/* Header row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
                  <div>
                    <p style={{ fontWeight: 700, fontFamily: 'var(--mono)', fontSize: 13, marginBottom: 3 }}>{order.order_number}</p>
                    <p style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>
                      {new Date(order.created_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <StatusPill type={order.payment_status === 'paid' ? 'paid' : 'pending'} label={order.payment_status === 'paid' ? 'Paid' : 'Pending payment'} />
                    <StatusPill type={order.fulfillment_status === 'fulfilled' ? 'shipped' : 'processing'} label={order.fulfillment_status === 'fulfilled' ? 'Shipped' : 'Processing'} />
                    <span style={{ fontWeight: 700, fontSize: 16, fontFamily: 'var(--display)' }}>${order.total.toFixed(2)}</span>
                  </div>
                </div>

                {/* Items list */}
                {orderProducts.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 14, borderBottom: '1px solid var(--line-2)', marginBottom: 14 }}>
                    {orderProducts.map(({ id, qty, product }) => product && (
                      <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5 }}>
                        <div className={`ph ${product.tone}`} style={{ width: 32, height: 32, borderRadius: 6, flexShrink: 0 }}>
                          <div className="ph-mark"><span style={{ fontSize: 7 }}>7OH</span></div>
                        </div>
                        <span style={{ color: 'var(--ink-2)', flex: 1, minWidth: 0 }}>{product.name}</span>
                        <span style={{ color: 'var(--ink-4)', flexShrink: 0 }}>×{qty}</span>
                        <span style={{ fontWeight: 600, flexShrink: 0, color: 'var(--ink)' }}>${(product.price * qty).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Reorder */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  {order.payment_status === 'pending' && order.payment_method === 'etransfer' && (
                    <p style={{ fontSize: 12.5, color: 'var(--warn)', flex: 1 }}>
                      Send e-Transfer to <strong>marketing7ohyea@gmail.com</strong> — reference <strong>{order.order_number}</strong>
                    </p>
                  )}
                  {!(order.payment_status === 'pending' && order.payment_method === 'etransfer') && (
                    <div style={{ flex: 1 }} />
                  )}
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
                    <Link href={`/account/orders/${order.id}`} className="btn btn-ghost btn-sm">
                      View details
                    </Link>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => handleReorder(order)}
                      disabled={reordering === order.id}
                    >
                      {reordering === order.id ? 'Adding…' : (
                        <>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
                          </svg>
                          Reorder
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
    </ErrorBoundary>
  );
}

function StatusPill({ type, label }: { type: 'paid' | 'pending' | 'shipped' | 'processing'; label: string }) {
  const styles: Record<string, { bg: string; color: string }> = {
    paid:       { bg: 'rgba(30,107,74,0.12)', color: 'var(--forest)' },
    pending:    { bg: 'var(--warn-bg)', color: 'var(--warn)' },
    shipped:    { bg: 'rgba(30,107,74,0.12)', color: 'var(--forest)' },
    processing: { bg: 'var(--line-2)', color: 'var(--ink-3)' },
  };
  const s = styles[type] || styles.processing;
  return (
    <span style={{
      padding: '4px 10px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 600,
      background: s.bg, color: s.color,
    }}>
      {label}
    </span>
  );
}
