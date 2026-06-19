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
  const addItem = useCart(s => s.addItem);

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

      <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 24 }}>Your orders</h2>

      {orders.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--ink-3)' }}>
          <p style={{ marginBottom: 20 }}>No orders yet.</p>
          <a href="/shop" className="btn btn-primary">Shop now</a>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {orders.map(order => (
            <div key={order.id} className="card" style={{ padding: '20px 24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <p style={{ fontWeight: 700, fontFamily: 'var(--mono)', fontSize: 13, marginBottom: 4 }}>{order.order_number}</p>
                  <p style={{ fontSize: 13, color: 'var(--ink-3)' }}>{new Date(order.created_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{
                    padding: '4px 10px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 600,
                    background: order.payment_status === 'paid' ? 'rgba(47,107,79,0.15)' : 'var(--warn-bg)',
                    color: order.payment_status === 'paid' ? 'var(--forest)' : 'var(--warn)',
                  }}>
                    {order.payment_status === 'paid' ? 'Paid' : 'Pending payment'}
                  </span>
                  <span style={{
                    padding: '4px 10px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 600,
                    background: order.fulfillment_status === 'fulfilled' ? 'rgba(47,107,79,0.15)' : 'var(--sage-tint)',
                    color: order.fulfillment_status === 'fulfilled' ? 'var(--forest)' : 'var(--ink-3)',
                  }}>
                    {order.fulfillment_status === 'fulfilled' ? 'Shipped' : 'Processing'}
                  </span>
                  <span style={{ fontWeight: 700, fontSize: 16 }}>${order.total.toFixed(2)}</span>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      order.items.forEach(item => {
                        if (PRODUCTS.find(p => p.id === item.id)) addItem(item.id, item.qty);
                      });
                      router.push('/cart');
                    }}
                    style={{ fontSize: 12 }}
                  >
                    Reorder
                  </button>
                </div>
              </div>
              {order.payment_status === 'pending' && order.payment_method === 'etransfer' && (
                <div style={{ marginTop: 16, padding: '12px 16px', background: 'var(--warn-bg)', borderRadius: 'var(--r-sm)', fontSize: 13, color: 'var(--warn)' }}>
                  Send e-Transfer to <strong>marketing7ohyea@gmail.com</strong> — use <strong>{order.order_number}</strong> as the message.
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
    </ErrorBoundary>
  );
}
