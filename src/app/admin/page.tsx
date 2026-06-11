'use client';

import { useState, useEffect, useCallback } from 'react';

interface Order {
  id: string;
  order_number: string;
  created_at: string;
  email: string;
  name: string;
  total: number;
  payment_method: string;
  payment_status: 'pending' | 'paid' | 'failed' | 'refunded';
  fulfillment_status: 'unfulfilled' | 'fulfilled' | 'cancelled';
  items: Array<{ id: string; qty: number }>;
}

const ADMIN_PASSWORD = '7ohyea-admin';

function StatusBadge({ status, type }: { status: string; type: 'payment' | 'fulfillment' }) {
  const colors: Record<string, { bg: string; color: string }> = {
    pending:     { bg: 'var(--warn-bg)', color: 'var(--warn)' },
    paid:        { bg: 'var(--sage-tint)', color: 'var(--forest-deep)' },
    failed:      { bg: '#fce8e8', color: '#c0392b' },
    refunded:    { bg: '#f0f0f0', color: '#666' },
    unfulfilled: { bg: 'var(--paper-2)', color: 'var(--ink-3)' },
    fulfilled:   { bg: 'var(--sage-tint)', color: 'var(--forest-deep)' },
    cancelled:   { bg: '#fce8e8', color: '#c0392b' },
  };
  const c = colors[status] || { bg: 'var(--paper-2)', color: 'var(--ink-3)' };
  return (
    <span style={{
      display: 'inline-block', padding: '4px 10px', borderRadius: 'var(--r-pill)',
      fontSize: 12, fontWeight: 600, background: c.bg, color: c.color,
      fontFamily: 'var(--mono)', letterSpacing: '0.04em', textTransform: 'uppercase',
    }}>
      {status}
    </span>
  );
}

export default function AdminPage() {
  const [authed, setAuthed] = useState(false);
  const [pw, setPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [updating, setUpdating] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem('7oh_admin') === '1') setAuthed(true);
    } catch {}
  }, []);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/orders');
      const data = await res.json();
      if (data.orders) setOrders(data.orders);
      else setError('Could not load orders.');
    } catch {
      setError('Network error loading orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authed) fetchOrders();
  }, [authed, fetchOrders]);

  const handleLogin = () => {
    if (pw === ADMIN_PASSWORD) {
      try { sessionStorage.setItem('7oh_admin', '1'); } catch {}
      setAuthed(true);
    } else {
      setPwError('Incorrect password.');
    }
  };

  const markPaid = async (orderId: string) => {
    setUpdating(orderId);
    try {
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: orderId, payment_status: 'paid' }),
      });
      const data = await res.json();
      if (data.order) {
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, payment_status: 'paid' } : o));
      }
    } catch {}
    setUpdating(null);
  };

  const markFulfilled = async (orderId: string) => {
    setUpdating(orderId);
    try {
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: orderId, fulfillment_status: 'fulfilled' }),
      });
      const data = await res.json();
      if (data.order) {
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, fulfillment_status: 'fulfilled' } : o));
      }
    } catch {}
    setUpdating(null);
  };

  // Password gate
  if (!authed) {
    return (
      <div style={{
        position: 'fixed', inset: 0,
        background: 'var(--forest-darker)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}>
        <div style={{
          background: 'var(--card)', borderRadius: 'var(--r-xl)',
          padding: '48px', maxWidth: 380, width: '100%',
          boxShadow: 'var(--sh-3)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 32 }}>
            <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--forest)', display: 'grid', placeItems: 'center' }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--paper)' }} />
            </div>
            <span className="display" style={{ fontSize: 18, fontWeight: 700 }}>
              <span style={{ color: 'var(--forest)' }}>7OH</span>
              <span style={{ color: 'var(--ink)' }}>YEA</span>
              <span style={{ color: 'var(--ink-3)', fontWeight: 400, fontSize: 14, marginLeft: 6 }}>Admin</span>
            </span>
          </div>

          <h1 style={{ fontSize: 22, marginBottom: 22 }}>Sign in to admin</h1>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'block' }}>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Password</span>
              <input
                type="password"
                value={pw}
                onChange={e => { setPw(e.target.value); setPwError(''); }}
                onKeyDown={e => e.key === 'Enter' && handleLogin()}
                placeholder="Admin password"
                autoFocus
                style={{
                  width: '100%', padding: '12px 16px', fontFamily: 'var(--sans)', fontSize: 15,
                  border: '1px solid var(--line)', borderRadius: 'var(--r-sm)',
                  background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
                }}
              />
            </label>
            {pwError && <p style={{ fontSize: 13, color: 'var(--warn)', margin: 0 }}>{pwError}</p>}
            <button className="btn btn-primary btn-block" onClick={handleLogin}>
              Sign in
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: 'var(--paper-2)', minHeight: '100vh' }}>
      {/* Admin header */}
      <div style={{
        background: 'var(--forest-darker)', color: 'var(--paper)',
        borderBottom: '1px solid rgba(255,255,255,.07)',
      }}>
        <div className="wrap" style={{ padding: '16px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--forest)', display: 'grid', placeItems: 'center' }}>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--paper)' }} />
            </div>
            <span className="display" style={{ fontSize: 17, fontWeight: 700 }}>
              <span style={{ color: '#7fb89a' }}>7OH</span>YEA
              <span style={{ color: 'var(--sage)', fontWeight: 400, fontSize: 13, marginLeft: 8 }}>Admin</span>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,.08)', color: 'var(--paper)', border: 'none' }} onClick={fetchOrders}>
              Refresh
            </button>
            <button
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,.08)', color: 'var(--paper)', border: 'none' }}
              onClick={() => { try { sessionStorage.removeItem('7oh_admin'); } catch {} setAuthed(false); }}
            >
              Sign out
            </button>
          </div>
        </div>
      </div>

      <div className="wrap" style={{ padding: '40px 32px' }}>
        {/* Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 36 }}>
          {[
            { label: 'Total orders', value: orders.length },
            { label: 'Pending payment', value: orders.filter(o => o.payment_status === 'pending').length },
            { label: 'Paid', value: orders.filter(o => o.payment_status === 'paid').length },
            { label: 'Unfulfilled', value: orders.filter(o => o.fulfillment_status === 'unfulfilled' && o.payment_status === 'paid').length },
          ].map((stat, i) => (
            <div key={i} className="card" style={{ padding: '20px 24px' }}>
              <div style={{ fontSize: 13, color: 'var(--ink-3)', marginBottom: 6 }}>{stat.label}</div>
              <div className="display" style={{ fontSize: 32, fontWeight: 700, color: 'var(--forest)' }}>{stat.value}</div>
            </div>
          ))}
        </div>

        <h1 style={{ fontSize: 24, marginBottom: 22 }}>Orders</h1>

        {loading && <p style={{ color: 'var(--ink-3)' }}>Loading orders…</p>}
        {error && <p style={{ color: 'var(--warn)' }}>{error}</p>}

        {!loading && !error && orders.length === 0 && (
          <div className="card" style={{ padding: '60px 32px', textAlign: 'center', color: 'var(--ink-3)' }}>
            No orders yet.
          </div>
        )}

        {orders.length > 0 && (
          <div className="card" style={{ overflow: 'hidden' }}>
            {/* Table header */}
            <div style={{
              display: 'grid', gridTemplateColumns: '1.2fr 1fr 1.5fr 1fr 1fr 1fr 1fr auto',
              padding: '12px 20px', background: 'var(--paper-2)',
              fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)',
              gap: 12,
            }}>
              <span>Order</span>
              <span>Date</span>
              <span>Customer</span>
              <span>Total</span>
              <span>Method</span>
              <span>Payment</span>
              <span>Fulfillment</span>
              <span>Actions</span>
            </div>

            {orders.map((order, i) => {
              const date = new Date(order.created_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
              return (
                <div key={order.id} style={{
                  display: 'grid', gridTemplateColumns: '1.2fr 1fr 1.5fr 1fr 1fr 1fr 1fr auto',
                  padding: '14px 20px', borderTop: '1px solid var(--line-2)',
                  alignItems: 'center', fontSize: 13.5, gap: 12,
                  background: i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,.012)',
                }}>
                  <span className="mono" style={{ fontWeight: 700, color: 'var(--forest-deep)', fontSize: 12 }}>{order.order_number}</span>
                  <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>{date}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{order.name || '—'}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{order.email}</div>
                  </div>
                  <span className="display" style={{ fontWeight: 700 }}>${order.total.toFixed(2)}</span>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'capitalize' }}>{order.payment_method}</span>
                  <StatusBadge status={order.payment_status} type="payment" />
                  <StatusBadge status={order.fulfillment_status} type="fulfillment" />
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    {order.payment_status === 'pending' && (
                      <button
                        className="btn btn-sm"
                        style={{ background: 'var(--forest)', color: 'var(--paper)', fontSize: 11.5, padding: '6px 12px' }}
                        onClick={() => markPaid(order.id)}
                        disabled={updating === order.id}
                      >
                        {updating === order.id ? '…' : 'Mark paid'}
                      </button>
                    )}
                    {order.payment_status === 'paid' && order.fulfillment_status === 'unfulfilled' && (
                      <button
                        className="btn btn-sm btn-ghost"
                        style={{ fontSize: 11.5, padding: '6px 12px' }}
                        onClick={() => markFulfilled(order.id)}
                        disabled={updating === order.id}
                      >
                        {updating === order.id ? '…' : 'Fulfill'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
