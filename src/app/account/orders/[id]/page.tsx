'use client';
import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useCart } from '@/lib/cart';
import { PRODUCTS, packTierLabel } from '@/lib/products';
import { orderLineAmount } from '@/lib/orderLine';
import type { Product } from '@/lib/products';
import { trackingUrl } from '@/app/account/page';
import { fetchWithTimeout } from '@/lib/fetchTimeout';
import { SITE } from '@/config/site';
import CopyField from '@/components/CopyField';
import { ETRANSFER_ADDRESS_IS_NEW, ETRANSFER_NEW_LABEL, NEW_CHIP } from '@/lib/etransferNotice';
import { ETRANSFER_QUESTION_LABEL, ETRANSFER_ANSWER_LABEL, ETRANSFER_SECURITY_NOTE, etransferNoticeFor } from '@/lib/etransferPayment';
import { useEtransferPayment } from '@/lib/useEtransferPayment';
import OrderItemThumb from '@/components/OrderItemThumb';
import { FULFILLED_LABEL, UNFULFILLED_LABEL, FULFILLED_NOTE, FULFILLED_NOTE_NO_TRACKING, fulfilledVia } from '@/lib/fulfilmentCopy';

interface Order {
  id: string;
  order_number: string;
  email: string;
  name: string;
  address?: { street?: string; unit?: string; city?: string; province?: string; postal?: string };
  /** `qty` counts PACKS; `pack` is units per pack. Both are needed to
   *  price or describe a line — see `orderLine.ts`. */
  items: { id: string; qty: number; pack?: number | null }[];
  subtotal?: number;
  shipping?: number;
  tax?: number;
  total: number;
  payment_method: string;
  payment_status: string;
  fulfillment_status: string;
  tracking_number?: string;
  carrier?: string;
  created_at: string;
}

export default function OrderDetailPage() {
  const router = useRouter();
  const params = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [catalog, setCatalog] = useState<Product[]>(PRODUCTS);
  // The live e-Transfer question/answer, editable in /admin → Emails.
  // 🔑 This screen matters MORE for it than /cart, not less: everyone who
  // reaches it is paying LATER, so they are furthest from having read anything
  // at checkout — and most likely to be looking at it after the owner has
  // changed the value.
  const { pay: etPay, ready: payReady } = useEtransferPayment();
  const addItem = useCart(s => s.addItem);
  const clearCart = useCart(s => s.clearCart);

  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setCatalog(d.products); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { router.push('/account/login'); return; }

      // No `.eq('email', …)`: it is case-sensitive while the RLS policy matches
      // on lower(email) OR user_id, so a differently-cased address made a real
      // order 404 for its own owner. `orders_select_own` already restricts this
      // to the signed-in customer's rows, so the id is the only filter needed.
      supabase
        .from('orders')
        .select('*')
        .eq('id', params.id)
        // maybeSingle, not single: single() reports "no rows" AS AN ERROR, so it
        // cannot distinguish an order that isn't theirs from a database that
        // could not be reached — and those want different words on screen.
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) { setLoadFailed(true); }
          else if (!data) { setNotFound(true); }
          else { setOrder(data); }
          setLoading(false);
        });
    });
  }, [router, params.id]);

  const handleReorder = () => {
    if (!order) return;
    setReordering(true);
    clearCart();
    order.items.forEach(item => {
      // ⚠️ `item.pack` must be passed. Without it a reorder of one 100-pack
      // rebuilt the cart as a SINGLE tablet at a hundredth of the price — the
      // same "qty is packs, not units" slip as the receipt. `/account`'s own
      // Buy-it-again already passed it; this copy did not.
      if (catalog.find(p => p.id === item.id)) addItem(item.id, item.qty, item.pack ?? 1);
    });
    setTimeout(() => router.push('/cart?checkout=1'), 80);
  };

  if (loading) return (
    <div className="wrap" style={{ padding: '60px 32px' }}>
      <div style={{ width: 120, height: 16, marginBottom: 40 }} className="skeleton" />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} style={{ height: 60 }} className="skeleton" />
        ))}
      </div>
    </div>
  );

  // Separate from "not found" on purpose: one says the order isn't theirs, the
  // other says we couldn't ask. Telling a customer their order does not exist
  // when the database was merely unreachable is the wrong end of that.
  if (loadFailed) return (
    <div className="wrap" style={{ padding: '60px 32px', textAlign: 'center' }}>
      <p style={{ fontWeight: 600, marginBottom: 8 }}>We couldn&apos;t load this order.</p>
      <p style={{ color: 'var(--ink-3)', marginBottom: 20, fontSize: 14 }}>
        Something went wrong fetching it — refreshing usually fixes it. Nothing is lost.
      </p>
      <button className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
    </div>
  );

  if (notFound) return (
    <div className="wrap" style={{ padding: '60px 32px', textAlign: 'center' }}>
      <p style={{ color: 'var(--ink-3)', marginBottom: 20 }}>Order not found.</p>
      <Link href="/account" className="btn btn-ghost">Back to account</Link>
    </div>
  );

  if (!order) return null;

  const orderProducts = order.items
    .map(item => ({ ...item, product: catalog.find(p => p.id === item.id) }))
    .filter(x => x.product);

  const addr = order.address;
  const addressLine = addr
    ? [addr.street, addr.unit, addr.city, addr.province, addr.postal].filter(Boolean).join(', ')
    : null;

  const subtotal = order.subtotal ?? order.total;
  const shipping = order.shipping ?? 0;
  const tax = order.tax ?? 0;
  const isEtransferPending = order.payment_method === 'etransfer' && order.payment_status === 'pending';

  return (
    <div className="wrap" style={{ padding: '48px 32px 80px', maxWidth: 720 }}>
      {/* Back */}
      <Link href="/account" style={{
        display: 'inline-flex', alignItems: 'center', gap: 6,
        fontSize: 13.5, color: 'var(--ink-3)', textDecoration: 'none', marginBottom: 36,
      }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5M12 5l-7 7 7 7"/>
        </svg>
        Back to orders
      </Link>

      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <p className="eyebrow" style={{ marginBottom: 6 }}>Order details</p>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 className="display" style={{ fontSize: 'clamp(1.4rem, 3vw, 1.9rem)', fontWeight: 700, marginBottom: 4 }}>
              {order.order_number}
            </h1>
            <p style={{ fontSize: 13.5, color: 'var(--ink-4)' }}>
              Placed {new Date(order.created_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <StatusPill type={order.payment_status === 'paid' ? 'paid' : 'pending'} label={order.payment_status === 'paid' ? 'Paid' : 'Pending payment'} />
            <StatusPill type={order.fulfillment_status === 'fulfilled' ? 'shipped' : 'processing'} label={order.fulfillment_status === 'fulfilled' ? FULFILLED_LABEL : UNFULFILLED_LABEL} />
          </div>
        </div>
      </div>

      {/* E-transfer notice */}
      {isEtransferPending && (
        <div style={{
          background: 'var(--warn-bg)', borderRadius: 'var(--r)', padding: '16px 20px',
          marginBottom: 24, border: '1px solid rgba(180,100,9,0.18)',
        }}>
          <p style={{ fontWeight: 700, color: 'var(--warn)', fontSize: 14, marginBottom: 10 }}>
            Action required: send your e-Transfer
          </p>
          {/* Copyable here too: this is the screen a customer comes back to when
              they pay later, so it is where the values actually get retyped. */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* Badged for the same reason as `/cart`, and it matters MORE here:
                this is the screen somebody returns to a day later to pay, so
                they are furthest from having read anything at checkout. */}
            <CopyField
              label="Send to"
              value={SITE.etransferEmail}
              badge={ETRANSFER_ADDRESS_IS_NEW ? ETRANSFER_NEW_LABEL : undefined}
            />
            <CopyField label="Amount" value={`$${order.total.toFixed(2)} CAD`} />
            <CopyField label="Message / reference" value={order.order_number} mono />
            {/* 🔴 The account came off autodeposit on 2026-10-25, so Interac
                requires the sender to set a security question — and this
                screen matters MORE than `/cart` for it, not less. Everyone
                who reaches here is paying later, so they are furthest from
                having read anything at checkout, and the address sitting here
                without the password is half an instruction somebody will act
                on. See `etransferPayment.ts`. */}
            {payReady && (
              <>
                <CopyField
                  label={ETRANSFER_QUESTION_LABEL}
                  value={etPay.question}
                  badge={ETRANSFER_ADDRESS_IS_NEW ? ETRANSFER_NEW_LABEL : undefined}
                />
                <CopyField
                  label={ETRANSFER_ANSWER_LABEL}
                  value={etPay.answer}
                  badge={ETRANSFER_ADDRESS_IS_NEW ? ETRANSFER_NEW_LABEL : undefined}
                />
              </>
            )}
          </div>
          {payReady && (
            <p style={{
              marginTop: 12, padding: '10px 12px', borderRadius: 'var(--r-sm)',
              background: '#fff', border: '2px solid var(--warn)',
              fontSize: 13, lineHeight: 1.55, color: 'var(--ink)',
            }}>
              {ETRANSFER_ADDRESS_IS_NEW && (
                <span style={{
                  ...NEW_CHIP, display: 'inline-block', fontSize: 10, fontWeight: 800,
                  letterSpacing: '0.08em', padding: '2px 7px', borderRadius: 'var(--r-pill)',
                  marginRight: 6,
                }}>{ETRANSFER_NEW_LABEL}</span>
              )}
              {/* 🔴 The switch chooses the sentence, never whether the two
                  fields above render. See `etransferPayment.ts`. */}
              <strong>{etransferNoticeFor(etPay)}</strong>{' '}
              {ETRANSFER_SECURITY_NOTE}
            </p>
          )}
          {/* 🔴 This screen carried the copyable values and NO instruction about
              what may go in the message — and it is the screen a customer comes
              back to when they pay later, so it is where the field actually gets
              filled in. Someone paying a day after ordering never sees the
              checkout copy again. Same wording as /cart deliberately: two
              phrasings of one rule invites the reader to work out which applies.
              Both halves are real — the order number is the only thing tying an
              incoming e-Transfer to an order, and the message travels through
              the customer's own bank, so naming the product there can get their
              transfer held. */}
          <p style={{
            marginTop: 12, padding: '10px 12px', borderRadius: 'var(--r-sm)',
            background: '#fff', border: '2px solid var(--warn)',
            fontSize: 13, lineHeight: 1.55, color: 'var(--ink)',
          }}>
            <strong style={{ color: 'var(--warn)' }}>Put ONLY your order number in the message.</strong>{' '}
            Nothing else — no product names, not &ldquo;7OH&rdquo;, &ldquo;mitragynine&rdquo; or
            &ldquo;kratom&rdquo;. It&apos;s the only thing that matches your payment to your order,
            and the message goes through your own bank.
          </p>
        </div>
      )}

      {/* Tracking */}
      {order.fulfillment_status === 'fulfilled' && order.tracking_number && (
        <div style={{
          background: 'var(--sage-tint)', borderRadius: 'var(--r)', padding: '14px 20px',
          marginBottom: 20, border: '1px solid rgba(0,0,0,0.1)',
          display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
        }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <rect x="1" y="3" width="15" height="13"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
          </svg>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--forest)', marginBottom: 2 }}>
              {fulfilledVia(order.carrier)}
            </p>
            <p style={{ fontSize: 12.5, fontFamily: 'var(--mono)', color: 'var(--ink-3)' }}>{order.tracking_number}</p>
          </div>
          <a href={trackingUrl(order.carrier, order.tracking_number)} target="_blank" rel="noreferrer"
            className="btn btn-sm" style={{ background: 'var(--forest)', color: 'var(--paper)', border: 'none', flexShrink: 0 }}>
            Track package →
          </a>
        </div>
      )}
      {/* 🔴 The sentence Kyle asked for, and it belongs HERE rather than only
          on the no-tracking case: a customer with a tracking number is exactly
          the one who checks it on day one, sees nothing, and writes in. Saying
          the parcel has not been handed over yet is what stops that. */}
      {order.fulfillment_status === 'fulfilled' && !!order.tracking_number && (
        <p style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: -8, marginBottom: 20, lineHeight: 1.55 }}>
          {FULFILLED_NOTE}
        </p>
      )}
      {order.fulfillment_status === 'fulfilled' && !order.tracking_number && (
        <div style={{ background: 'var(--sage-tint)', borderRadius: 'var(--r)', padding: '12px 20px', marginBottom: 20, fontSize: 13.5, color: 'var(--forest)' }}>
          {FULFILLED_NOTE_NO_TRACKING}
        </div>
      )}

      {/* Items */}
      <div className="card" style={{ marginBottom: 16, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--line-2)' }}>
          <p style={{ fontSize: 11, fontWeight: 700, fontFamily: 'var(--mono)', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>
            Items ordered
          </p>
        </div>
        <div>
          {/* 🔴 Priced and labelled BY THE PACK. This read
              `product.price × qty` with `×{qty} @ ${product.price}` beside it —
              `price` is the per-UNIT figure and `qty` counts PACKS, so someone
              who bought one 100-pack saw "$2.65 · ×1 @ $2.65" on a $238 order.
              The same expression was on the receipt and a customer reported it
              2026-09-14; `orderLine.ts` is now the only place either is worked
              out. */}
          {orderProducts.map(({ id, qty, pack, product }, i) => product && (
            // Keyed on the pack too: the same product at two sizes is two
            // legitimate lines, and a duplicate key drops one of them.
            <div key={`${id}::${pack ?? 1}::${i}`} style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px',
              borderBottom: i < orderProducts.length - 1 ? '1px solid var(--line-2)' : 'none',
            }}>
              <OrderItemThumb product={product} size={44} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontWeight: 600, fontSize: 14, color: 'var(--ink)', marginBottom: 2 }}>{product.name}</p>
                <p style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>{product.sub}</p>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <p style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)', marginBottom: 2 }}>
                  ${orderLineAmount(product, qty, pack).toFixed(2)}
                </p>
                <p style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>
                  ×{qty} @ {packTierLabel(pack ?? 1, product.unit ?? undefined)}
                </p>
              </div>
            </div>
          ))}
        </div>
        {/* Totals */}
        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--line-2)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, color: 'var(--ink-3)' }}>
            <span>Subtotal</span>
            <span>${subtotal.toFixed(2)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, color: 'var(--ink-3)' }}>
            <span>Shipping</span>
            <span>{shipping === 0 ? 'Free' : `$${shipping.toFixed(2)}`}</span>
          </div>
          {tax > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, color: 'var(--ink-3)' }}>
              <span>Tax</span>
              <span>${tax.toFixed(2)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 700, color: 'var(--ink)', paddingTop: 6, borderTop: '1px solid var(--line-2)', marginTop: 2 }}>
            <span>Total</span>
            <span>${order.total.toFixed(2)} CAD</span>
          </div>
        </div>
      </div>

      {/* Shipping & Payment */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 28 }}>
        {addressLine && (
          <div className="card" style={{ padding: '16px 20px' }}>
            <p style={{ fontSize: 11, fontWeight: 700, fontFamily: 'var(--mono)', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 10 }}>Ship to</p>
            <p style={{ fontWeight: 600, fontSize: 14, color: 'var(--ink)', marginBottom: 4 }}>{order.name}</p>
            {addr?.street && <p style={{ fontSize: 13.5, color: 'var(--ink-3)' }}>{addr.street}</p>}
            {addr?.unit && <p style={{ fontSize: 13.5, color: 'var(--ink-3)' }}>{addr.unit}</p>}
            {(addr?.city || addr?.province || addr?.postal) && (
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)' }}>
                {[addr.city, addr.province, addr.postal].filter(Boolean).join(', ')}
              </p>
            )}
          </div>
        )}
        <div className="card" style={{ padding: '16px 20px' }}>
          <p style={{ fontSize: 11, fontWeight: 700, fontFamily: 'var(--mono)', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 10 }}>Payment</p>
          <p style={{ fontWeight: 600, fontSize: 14, color: 'var(--ink)', marginBottom: 4, textTransform: 'capitalize' }}>
            {order.payment_method === 'etransfer' ? 'e-Transfer' : order.payment_method}
          </p>
          <StatusPill type={order.payment_status === 'paid' ? 'paid' : 'pending'} label={order.payment_status === 'paid' ? 'Payment confirmed' : 'Awaiting payment'} />
        </div>
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button
          className="btn btn-primary"
          onClick={handleReorder}
          disabled={reordering}
        >
          {reordering ? 'Adding…' : (
            <>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
              </svg>
              Reorder
            </>
          )}
        </button>
        <Link href="/account" className="btn btn-ghost">Back to orders</Link>
      </div>
    </div>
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
