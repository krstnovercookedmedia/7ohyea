'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { PRODUCTS } from '@/lib/products';

type PaymentMethod = 'etransfer' | 'card' | 'debit';

interface OrderForm {
  name: string;
  email: string;
  address: string;
  city: string;
  province: string;
  postal: string;
  paymentMethod: PaymentMethod;
}

interface EtransferOrder {
  orderNumber: string;
  total: number;
  email: string;
}

export default function CartPage() {
  const { items, removeItem, setQty, clearCart, cartTotal } = useCart();
  const [step, setStep] = useState<'cart' | 'checkout'>('cart');
  const [submitting, setSubmitting] = useState(false);
  const [etransferOrder, setEtransferOrder] = useState<EtransferOrder | null>(null);
  const [form, setForm] = useState<OrderForm>({
    name: '', email: '', address: '', city: '', province: 'BC', postal: '',
    paymentMethod: 'etransfer',
  });

  const setF = (k: keyof OrderForm, v: string) => setForm(p => ({ ...p, [k]: v }));

  const subtotal = cartTotal();
  const shipping = subtotal > 0 ? 12 : 0;
  const total = subtotal + shipping;

  const cartProducts = items.map(item => {
    const p = PRODUCTS.find(x => x.id === item.id);
    return { ...item, product: p };
  }).filter(x => x.product);

  const unavailableItems = items.filter(item => !PRODUCTS.find(x => x.id === item.id));

  const handleCheckout = async () => {
    if (!form.name || !form.email || !form.address || !form.city || !form.postal) {
      alert('Please fill in all required fields.');
      return;
    }
    setSubmitting(true);

    try {
      if (form.paymentMethod === 'etransfer') {
        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            address: { street: form.address, city: form.city, province: form.province, postal: form.postal },
            items: items,
            subtotal,
            shipping,
            total,
          }),
        });
        const data = await res.json();
        if (data.order) {
          clearCart();
          setEtransferOrder({ orderNumber: data.order.order_number, total, email: form.email });
        } else {
          alert('Something went wrong. Please try again.');
        }
      } else {
        // Stripe checkout
        const res = await fetch('/api/create-checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items,
            email: form.email,
            name: form.name,
            address: { street: form.address, city: form.city, province: form.province, postal: form.postal },
            shipping,
          }),
        });
        const data = await res.json();
        if (data.url) {
          clearCart();
          window.location.href = data.url;
        } else {
          alert('Could not create checkout session. Please try again.');
        }
      }
    } catch {
      alert('Network error. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // E-Transfer success
  if (etransferOrder) {
    return (
      <div className="rise">
        <div className="wrap" style={{ padding: '64px 32px', maxWidth: 640 }}>
          <div style={{ textAlign: 'center', marginBottom: 40 }}>
            <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 22px' }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5"/>
              </svg>
            </div>
            <h1 className="display" style={{ fontSize: 36, marginBottom: 12 }}>Order confirmed!</h1>
            <p style={{ fontSize: 16, color: 'var(--ink-3)' }}>Order {etransferOrder.orderNumber} · Confirmation sent to {etransferOrder.email}</p>
          </div>

          <div className="card" style={{ padding: 32, background: 'var(--forest)', color: 'var(--on-accent)', border: 'none', marginBottom: 24 }}>
            <h2 style={{ fontSize: 20, marginBottom: 14, color: 'var(--paper)' }}>Complete your payment via Interac e-Transfer</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ padding: '14px 18px', background: 'rgba(255,255,255,.1)', borderRadius: 'var(--r-sm)' }}>
                <div style={{ fontSize: 12, color: 'var(--sage-soft)', marginBottom: 4, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Send to</div>
                <div className="display" style={{ fontSize: 22, fontWeight: 700 }}>marketing7ohyea@gmail.com</div>
              </div>
              <div style={{ padding: '14px 18px', background: 'rgba(255,255,255,.1)', borderRadius: 'var(--r-sm)' }}>
                <div style={{ fontSize: 12, color: 'var(--sage-soft)', marginBottom: 4, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Amount</div>
                <div className="display" style={{ fontSize: 22, fontWeight: 700 }}>${etransferOrder.total.toFixed(2)} CAD</div>
              </div>
              <div style={{ padding: '14px 18px', background: 'rgba(255,255,255,.1)', borderRadius: 'var(--r-sm)' }}>
                <div style={{ fontSize: 12, color: 'var(--sage-soft)', marginBottom: 4, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Message / reference</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 700 }}>{etransferOrder.orderNumber}</div>
              </div>
            </div>
            <p style={{ fontSize: 13, color: 'var(--sage-soft)', marginTop: 16, lineHeight: 1.6 }}>
              Your order will be processed once we receive your e-Transfer. Orders are typically fulfilled within 1–2 business days of payment confirmation.
            </p>
          </div>

          <div style={{ textAlign: 'center' }}>
            <Link href="/shop" className="btn btn-ghost">Continue shopping</Link>
          </div>
        </div>
      </div>
    );
  }

  // Empty cart
  if (items.length === 0 && step === 'cart') {
    return (
      <div className="rise">
        <div className="wrap" style={{ padding: '80px 32px', textAlign: 'center' }}>
          <div style={{ maxWidth: 400, margin: '0 auto' }}>
            <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 24px' }}>
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/>
                <line x1="3" y1="6" x2="21" y2="6"/>
                <path d="M16 10a4 4 0 01-8 0"/>
              </svg>
            </div>
            <h1 className="display" style={{ fontSize: 32, marginBottom: 12 }}>Your cart is empty</h1>
            <p style={{ fontSize: 15.5, color: 'var(--ink-3)', lineHeight: 1.6, marginBottom: 28 }}>
              Browse our research-grade 7OH products to get started.
            </p>
            <Link href="/shop" className="btn btn-primary btn-lg">Shop the catalog</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rise">
      <div className="wrap" style={{ padding: '40px 32px 80px' }}>
        <h1 className="display" style={{ fontSize: 36, marginBottom: 32 }}>
          {step === 'cart' ? 'Your cart' : 'Checkout'}
        </h1>

        <div className="grid-cart-layout">
          {/* Main */}
          <div>
            {step === 'cart' ? (
              <>
                {/* Cart items */}
                {unavailableItems.length > 0 && (
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 16px', background: 'var(--warn-bg)', borderRadius: 'var(--r-sm)', marginBottom: 16, fontSize: 13, color: 'var(--warn)' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }}>
                      <path d="M12 2L2 20h20L12 2z" strokeLinejoin="round"/><path d="M12 9v5M12 17h.01" strokeLinecap="round"/>
                    </svg>
                    <span>
                      {unavailableItems.length === 1 ? '1 item' : `${unavailableItems.length} items`} in your cart {unavailableItems.length === 1 ? 'is' : 'are'} no longer available and {unavailableItems.length === 1 ? 'has' : 'have'} been removed from your order.
                    </span>
                  </div>
                )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 28 }}>
                  {cartProducts.map(({ id, qty, product }) => product && (
                    <div key={id} className="card cart-item-row" style={{ padding: '16px 20px' }}>
                      <div className={`ph ${product.tone}`} style={{ width: 72, height: 72, borderRadius: 'var(--r)', flexShrink: 0 }}>
                        <div className="ph-mark"><span style={{ fontSize: 9 }}>7OH</span></div>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 3 }}>{product.name}</h3>
                        <p style={{ fontSize: 13, color: 'var(--ink-3)' }}>{product.sub}</p>
                      </div>
                      <div className="cart-item-controls">
                        <div style={{ display: 'flex', alignItems: 'center', border: '1px solid var(--line)', borderRadius: 99, overflow: 'hidden' }}>
                          <button onClick={() => setQty(id, qty - 1)} style={{ padding: '8px 13px', fontSize: 16, color: 'var(--ink-2)' }}>−</button>
                          <span className="tnum" style={{ width: 24, textAlign: 'center', fontWeight: 600, fontSize: 14 }}>{qty}</span>
                          <button
                            onClick={() => setQty(id, Math.min(20, qty + 1))}
                            style={{ padding: '8px 13px', fontSize: 16, color: qty >= 20 ? 'var(--ink-4)' : 'var(--ink-2)' }}
                            disabled={qty >= 20}
                            title={qty >= 20 ? 'Maximum quantity reached' : undefined}
                          >+</button>
                        </div>{qty >= 20 && <span style={{ fontSize: 11, color: 'var(--ink-3)', display: 'block', textAlign: 'center', marginTop: 3 }}>Max 20</span>}
                        <span className="display" style={{ fontSize: 18, fontWeight: 700, minWidth: 72, textAlign: 'right' }}>
                          ${(product.price * qty).toFixed(2)}
                        </span>
                        <button onClick={() => removeItem(id)} style={{ padding: 6, color: 'var(--ink-4)' }} title="Remove">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                            <path d="M18 6L6 18M6 6l12 12"/>
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: 'var(--sage-tint)', borderRadius: 'var(--r-sm)', marginBottom: 16, fontSize: 13, color: 'var(--ink-3)' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="1" y="3" width="15" height="13"/><path d="M16 8h4l3 5v3h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
                  </svg>
                  <span>Flat <strong>$12 shipping</strong> to any Canadian address — calculated below</span>
                </div>
                <button className="btn btn-primary" onClick={() => setStep('checkout')}>
                  Proceed to checkout →
                </button>
              </>
            ) : (
              /* Checkout form */
              <div className="card" style={{ padding: 32 }}>
                <h2 style={{ fontSize: 20, marginBottom: 22 }}>Shipping information</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="grid-2col-cart">
                    <FormField label="Full name *" value={form.name} onChange={v => setF('name', v)} placeholder="Your name" />
                    <FormField label="Email *" value={form.email} onChange={v => setF('email', v)} placeholder="you@email.com" type="email" />
                  </div>
                  <FormField label="Street address *" value={form.address} onChange={v => setF('address', v)} placeholder="123 Main Street" />
                  <div className="grid-3col-cart">
                    <FormField label="City *" value={form.city} onChange={v => setF('city', v)} placeholder="Nanaimo" />
                    <div>
                      <label style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Province</label>
                      <select value={form.province} onChange={e => setF('province', e.target.value)} style={{
                        width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5,
                        border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)',
                      }}>
                        {['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT'].map(p => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                    <FormField label="Postal code *" value={form.postal} onChange={v => setF('postal', v)} placeholder="V9R 1A1" />
                  </div>

                  <div style={{ marginTop: 8 }}>
                    <h2 style={{ fontSize: 20, marginBottom: 16 }}>Payment method</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {([
                        { id: 'etransfer' as PaymentMethod, label: 'Interac e-Transfer', sub: 'Send to marketing7ohyea@gmail.com after placing order', icon: '🏦' },
                        { id: 'card' as PaymentMethod, label: 'Credit card', sub: 'Visa, Mastercard, Amex — via Stripe', icon: '💳' },
                        { id: 'debit' as PaymentMethod, label: 'Debit card', sub: 'Interac debit via Stripe', icon: '💳' },
                      ] as const).map(method => (
                        <label key={method.id} style={{
                          display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px',
                          border: `1px solid ${form.paymentMethod === method.id ? 'var(--forest)' : 'var(--line)'}`,
                          borderRadius: 'var(--r)',
                          background: form.paymentMethod === method.id ? 'var(--sage-tint)' : 'var(--card)',
                          cursor: 'pointer',
                          transition: 'all .15s',
                        }}>
                          <input
                            type="radio"
                            name="payment"
                            value={method.id}
                            checked={form.paymentMethod === method.id}
                            onChange={() => setF('paymentMethod', method.id)}
                            style={{ accentColor: 'var(--forest)' }}
                          />
                          <span style={{ fontSize: 18 }}>{method.icon}</span>
                          <div>
                            <div style={{ fontSize: 15, fontWeight: 600 }}>{method.label}</div>
                            <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{method.sub}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                    <button className="btn btn-ghost" onClick={() => setStep('cart')}>← Back to cart</button>
                    <button
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      onClick={handleCheckout}
                      disabled={submitting}
                    >
                      {submitting ? 'Processing…' : form.paymentMethod === 'etransfer' ? 'Place order' : 'Pay with Stripe →'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Order summary */}
          <div className="card" style={{ padding: 24, position: 'sticky', top: 88, alignSelf: 'start' }}>
            <h2 style={{ fontSize: 17, marginBottom: 18 }}>Order summary</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 18 }}>
              {cartProducts.map(({ id, qty, product }) => product && (
                <div key={id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13.5 }}>
                  <span style={{ color: 'var(--ink-2)' }}>{product.name} <span style={{ color: 'var(--ink-3)' }}>×{qty}</span></span>
                  <span style={{ fontWeight: 600, flexShrink: 0 }}>${(product.price * qty).toFixed(2)}</span>
                </div>
              ))}
            </div>
            <hr className="rule" style={{ marginBottom: 14 }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 8 }}>
              <span style={{ color: 'var(--ink-3)' }}>Subtotal</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 16 }}>
              <span style={{ color: 'var(--ink-3)' }}>Shipping</span>
              <span>${shipping.toFixed(2)}</span>
            </div>
            <hr className="rule" style={{ marginBottom: 14 }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 17 }}>
              <span>Total</span>
              <span className="display">${total.toFixed(2)} CAD</span>
            </div>
            <p style={{ fontSize: 11.5, color: 'var(--ink-4)', marginTop: 12, lineHeight: 1.5 }}>
              By ordering you confirm these materials are for research use only and are legal to possess where you are.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function FormField({
  label, value, onChange, placeholder, type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <label style={{ display: 'block' }}>
      <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>{label}</span>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        style={{
          width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5,
          border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)',
          color: 'var(--ink)', outline: 'none',
        }}
        onFocus={e => (e.target.style.borderColor = 'var(--forest)')}
        onBlur={e => (e.target.style.borderColor = 'var(--line)')}
      />
    </label>
  );
}
