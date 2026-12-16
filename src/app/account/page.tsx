'use client';

import { trackingUrl } from '@/lib/tracking';
import { FULFILLED_LABEL, UNFULFILLED_LABEL } from '@/lib/fulfilmentCopy';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { leakedPasswordError, MIN_PASSWORD } from '@/lib/password';
import { isCanadianPostal, provinceMismatch } from '@/lib/postal';
import { useCart } from '@/lib/cart';
import { PRODUCTS, packTierLabel } from '@/lib/products';
import { orderLineAmount } from '@/lib/orderLine';
import type { Product } from '@/lib/products';
import ErrorBoundary from '@/components/ErrorBoundary';
import ProductCard from '@/components/ProductCard';
import OrderItemThumb from '@/components/OrderItemThumb';
import { useFavorites, useHydrated } from '@/lib/favorites';
import { SkeletonOrderRow } from '@/components/Skeleton';
import type { User } from '@supabase/supabase-js';
import { fetchWithTimeout } from '@/lib/fetchTimeout';
import { SITE } from '@/config/site';
import {
  ETRANSFER_QUESTION_LABEL,
} from '@/lib/etransferPayment';
import { useEtransferPayment } from '@/lib/useEtransferPayment';

type AccountTab = 'orders' | 'saved' | 'profile';

interface Order {
  id: string;
  order_number: string;
  total: number;
  payment_method: string;
  payment_status: string;
  fulfillment_status: string;
  tracking_number?: string;
  carrier?: string;
  created_at: string;
  items: { id: string; qty: number; pack?: number }[];
}

interface SavedAddress {
  id: string;
  label: string;
  name: string;
  street: string;
  city: string;
  province: string;
  postal: string;
  /** Optional here, required at checkout — addresses saved before this exists
   *  have none, and refusing to show them would be worse than a blank field. */
  phone?: string;
}

// ── Sub-sections ────────────────────────────────────────────────────────────

function OrdersSection({ user }: { user: User }) {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reordering, setReordering] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Product[]>(PRODUCTS);
  // The live e-Transfer question/answer, for the pending-order line below.
  const { pay: etPay, ready: payReady } = useEtransferPayment();
  const addItem = useCart(s => s.addItem);
  const clearCart = useCart(s => s.clearCart);

  // No `.eq('email', …)` here, deliberately.
  //
  // Two bugs lived in that filter. `.eq` is case-SENSITIVE while the RLS policy
  // matches `lower(email) = lower(jwt email)` — so an order stored with any
  // different capitalisation was hidden by our own query even though the policy
  // would have returned it. And the filter ignored `user_id`, which the policy
  // also honours, so an order linked to the account but placed under another
  // address never appeared either.
  //
  // `orders_select_own` (2026_08_rls_initplan_perf.sql) is the filter: it returns
  // this customer's rows and nobody else's. A client-side filter on top can only
  // ever be stricter than the policy, never safer, and drifts from it silently.
  useEffect(() => {
    supabase.from('orders').select('*').order('created_at', { ascending: false })
      .then(({ data, error }) => {
        // Whether the database ANSWERED, not whether it answered with rows —
        // the same rule as rowsOrFallback. Discarding `error` rendered a failed
        // query as "No orders yet", which is indistinguishable from a customer
        // who has never bought anything, and is how "my orders are missing"
        // becomes unreportable.
        if (error) setLoadFailed(true);
        setOrders(data || []);
        setLoading(false);
      });
  }, [user.email]);

  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setCatalog(d.products); })
      .catch(() => {});
  }, []);

  const handleReorder = (order: Order) => {
    setReordering(order.id);
    clearCart();
    order.items.forEach(item => {
      if (catalog.find(p => p.id === item.id)) addItem(item.id, item.qty, item.pack);
    });
    setTimeout(() => router.push('/cart?checkout=1'), 80);
  };

  if (loading) return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {Array.from({ length: 3 }).map((_, i) => <SkeletonOrderRow key={i} />)}
    </div>
  );

  // A failed read and an empty history are the same empty array, and they must
  // not read the same to a customer: one is a fault they can retry, the other is
  // a fact. Telling someone "No orders yet" when their orders exist but could
  // not be fetched is the worst version of this.
  if (loadFailed && orders.length === 0) return (
    <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--ink-3)' }}>
      <p style={{ marginBottom: 8, fontWeight: 600, color: 'var(--ink)' }}>We couldn&apos;t load your orders.</p>
      <p style={{ marginBottom: 20, fontSize: 14 }}>
        Something went wrong fetching them — refreshing usually fixes it. Your orders are safe.
      </p>
      <button className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
    </div>
  );

  if (orders.length === 0) return (
    <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--ink-3)' }}>
      <p style={{ marginBottom: 20 }}>No orders yet.</p>
      {/* Named explicitly: a guest checkout under a different address is a real
          and confusing case, and "No orders yet" alone invites a support email. */}
      <p style={{ marginBottom: 20, fontSize: 13.5 }}>
        Ordered as a guest with a different email address? Those orders live under
        that address — contact us and we&apos;ll link them up.
      </p>
      <Link href="/shop" className="btn btn-primary">Shop now</Link>
    </div>
  );

  const last = orders[0];
  const lastNames = last.items.map(i => catalog.find(p => p.id === i.id)?.name).filter(Boolean) as string[];
  const lastSummary = lastNames.length
    ? lastNames.slice(0, 2).join(', ') + (lastNames.length > 2 ? ` +${lastNames.length - 2} more` : '')
    : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* One-tap reorder of the most recent order */}
      {lastNames.length > 0 && (
        <div className="card" style={{ padding: '18px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', background: 'var(--forest)', color: '#fff', border: 'none' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12.5, opacity: .82, marginBottom: 2 }}>Order again in one tap</div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Reorder your last order: {lastSummary}</div>
          </div>
          <button className="btn btn-sm" style={{ background: 'var(--paper)', color: 'var(--forest)', fontWeight: 700, flexShrink: 0 }} onClick={() => handleReorder(last)} disabled={reordering === last.id}>
            {reordering === last.id ? 'Adding…' : '↻ Reorder last order'}
          </button>
        </div>
      )}
      {orders.map(order => {
        const orderProducts = order.items
          .map(item => ({ ...item, product: catalog.find(p => p.id === item.id) }))
          .filter(x => x.product);

        return (
          <div key={order.id} className="card" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
              <div>
                <p style={{ fontWeight: 700, fontFamily: 'var(--mono)', fontSize: 13, marginBottom: 3 }}>{order.order_number}</p>
                <p style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>
                  {new Date(order.created_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <StatusPill type={order.payment_status === 'paid' ? 'paid' : 'pending'} label={order.payment_status === 'paid' ? 'Paid' : 'Pending payment'} />
                <StatusPill type={order.fulfillment_status === 'fulfilled' ? 'shipped' : 'processing'} label={order.fulfillment_status === 'fulfilled' ? FULFILLED_LABEL : UNFULFILLED_LABEL} />
                <span style={{ fontWeight: 700, fontSize: 16, fontFamily: 'var(--display)' }}>${order.total.toFixed(2)}</span>
              </div>
            </div>

            {orderProducts.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 14, borderBottom: '1px solid var(--line-2)', marginBottom: 14 }}>
                {/* Pack-aware, like the receipt and the order page — see
                    `orderLine.ts`. `product.price × qty` priced one 100-pack as
                    a single tablet. */}
                {orderProducts.map(({ id, qty, pack, product }, i) => product && (
                  <div key={`${id}::${pack ?? 1}::${i}`} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5 }}>
                    <OrderItemThumb product={product} size={32} />
                    <span style={{ color: 'var(--ink-2)', flex: 1, minWidth: 0 }}>{product.name}</span>
                    <span style={{ color: 'var(--ink-4)', flexShrink: 0 }}>
                      ×{qty} {packTierLabel(pack ?? 1, product.unit ?? undefined)}
                    </span>
                    <span style={{ fontWeight: 600, flexShrink: 0, color: 'var(--ink)' }}>
                      ${orderLineAmount(product, qty, pack).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Tracking */}
            {order.fulfillment_status === 'fulfilled' && order.tracking_number && (
              <div style={{ padding: '10px 14px', background: 'var(--sage-tint)', borderRadius: 'var(--r-sm)', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="1" y="3" width="15" height="13"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
                </svg>
                <span style={{ fontSize: 13, color: 'var(--forest)', flex: 1 }}>
                  {order.carrier && <strong>{order.carrier} · </strong>}
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 12 }}>{order.tracking_number}</span>
                </span>
                <a href={trackingUrl(order.carrier, order.tracking_number)} target="_blank" rel="noreferrer"
                  style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--forest)', textDecoration: 'none', whiteSpace: 'nowrap' }}>
                  Track package →
                </a>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              {/* 🔴 Names the security question as well as the address, and
                  that is not optional tidiness: the account came off
                  autodeposit on 2026-10-25, so an address WITHOUT the password
                  is half an instruction — and it is the half a customer can
                  act on. They send, nobody here can answer their own question,
                  and the transfer expires back to them with nothing on our
                  side failing. See `etransferPayment.ts`. Kept to one line;
                  the copyable fields live on the order page behind View
                  details. */}
              {order.payment_status === 'pending' && order.payment_method === 'etransfer' && (
                <p style={{ fontSize: 12.5, color: 'var(--warn)', flex: 1 }}>
                  Send e-Transfer to <strong>{SITE.etransferEmail}</strong>, ref <strong>{order.order_number}</strong>
                  {/* 🔴 Not gated on the autodeposit switch: an address
                      without the password is half an instruction, and which
                      half is missing must not depend on a claim about
                      somebody else's bank. See `etransferPayment.ts`. */}
                  {payReady && (
                    <> — {ETRANSFER_QUESTION_LABEL.toLowerCase()} <strong>{etPay.question}</strong>,
                    {' '}answer <strong>{etPay.answer}</strong></>
                  )}
                </p>
              )}
              {!(order.payment_status === 'pending' && order.payment_method === 'etransfer') && <div style={{ flex: 1 }} />}
              <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
                <Link href={`/account/orders/${order.id}`} className="btn btn-ghost btn-sm">View details</Link>
                <button className="btn btn-primary btn-sm" onClick={() => handleReorder(order)} disabled={reordering === order.id}>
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
  );
}

interface LoyaltyHistory { type: string; points: number; created_at: string }
interface LoyaltyData {
  enabled: boolean; redeemRate: number; balance: number;
  earnRate?: number; reviewPoints?: number; maxRedeemPct?: number;
  referralPoints?: number; spend?: number; tierMult?: number;
  nextTierAt?: number | null; nextTierMult?: number | null;
  referralCode?: string; history?: LoyaltyHistory[];
}

const LEDGER_LABEL: Record<string, string> = {
  earn: 'Order earnings', redeem: 'Redeemed at checkout', reverse: 'Reversed (refund)',
  signup: 'Welcome bonus', referral: 'Referral reward', review: 'Review reward', adjust: 'Adjustment',
  expire: 'Points expired', reverse_referral: 'Referral reward reversed (refund)',
  reverse_review: 'Review reward reversed',
};

function LoyaltyCard() {
  const [data, setData] = useState<LoyaltyData | null>(null);
  const [copied, setCopied] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      try {
        const res = await fetch('/api/loyalty', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: session.access_token, detail: true }),
        });
        const d = await res.json();
        if (d?.enabled && d?.signedIn) setData(d);
      } catch {}
    });
  }, []);

  if (!data?.enabled) return null;

  const value = data.balance * data.redeemRate;
  const shareUrl = typeof window !== 'undefined' && data.referralCode
    ? `${window.location.origin}/shop?ref=${data.referralCode}` : '';
  const copyShare = async () => {
    try { await navigator.clipboard.writeText(shareUrl); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch {}
  };

  return (
    <div style={{ marginBottom: 28 }}>
      <div className="card" style={{ padding: '20px 24px', background: 'var(--forest)', color: '#fff', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', borderRadius: data.referralCode || (data.history?.length ?? 0) > 0 ? 'var(--r-lg) var(--r-lg) 0 0' : undefined }}>
        <div>
          <div style={{ fontSize: 12.5, opacity: .82, marginBottom: 4, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Loyalty points</div>
          <div className="display" style={{ fontSize: 30, fontWeight: 700, lineHeight: 1 }}>
            {data.balance.toLocaleString('en-CA')} <span style={{ fontSize: 15, fontWeight: 500, opacity: .82 }}>points</span>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 12.5, opacity: .82, marginBottom: 4 }}>Worth</div>
          <div className="display" style={{ fontSize: 22, fontWeight: 700 }}>${value.toFixed(2)}</div>
          <div style={{ fontSize: 11.5, opacity: .7, marginTop: 2 }}>Redeem at checkout</div>
        </div>
      </div>

      {/* How the balance grows. The card showed a number and a referral code, so
          the two other ways to earn — spending and reviewing — were invisible to
          the person most likely to act on them. Every figure is read from the
          live config and each line hides when its value is 0, so nothing here
          promises something /admin has switched off. */}
      {(!!data.earnRate || !!data.reviewPoints) && (
        <div className="card" style={{ padding: '14px 24px', border: '1px solid var(--line)', borderTop: 'none', borderRadius: 0, boxShadow: 'none' }}>
          <div style={{ fontSize: 11.5, color: 'var(--ink-4)', fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 8 }}>
            How you earn
          </div>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: 'var(--ink-2)' }}>
            {!!data.earnRate && data.earnRate > 0 && (
              <li>
                <strong style={{ color: 'var(--forest)' }}>1 point</strong> for every{' '}
                ${Math.round(1 / data.earnRate)} of product on a paid order
              </li>
            )}
            {!!data.reviewPoints && data.reviewPoints > 0 && (
              <li>
                <strong style={{ color: 'var(--forest)' }}>{data.reviewPoints} point{data.reviewPoints === 1 ? '' : 's'}</strong>{' '}
                for a review, once it&apos;s approved
              </li>
            )}
            {!!data.referralPoints && data.referralPoints > 0 && (
              <li>
                <strong style={{ color: 'var(--forest)' }}>{data.referralPoints} points</strong>{' '}
                when someone you referred places their first order
              </li>
            )}
          </ul>
        </div>
      )}

      {/* Referral share */}
      {data.referralCode && (
        <div className="card" style={{ padding: '16px 24px', border: '1px solid var(--line)', borderTop: 'none', borderRadius: 0, boxShadow: 'none' }}>
          <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginBottom: 8 }}>
            {/* No `?? 200` fallback. That literal was the original seed value and
                the live setting is 20, so a response missing the field promised a
                customer ten times the bonus they'd actually get. A number this
                page states is a commitment — better to say it vaguely than
                confidently wrong. */}
            Refer a friend. They use your code at checkout, you earn{' '}
            <strong style={{ color: 'var(--forest)' }}>
              {data.referralPoints ? `${data.referralPoints} points` : 'bonus points'}
            </strong>{' '}
            on their first order.
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: 15, fontWeight: 700, color: 'var(--forest)', background: 'var(--sage-tint)', padding: '6px 12px', borderRadius: 'var(--r-sm)', letterSpacing: '.04em' }}>{data.referralCode}</span>
            <button className="btn btn-ghost btn-sm" onClick={copyShare} style={{ fontSize: 13 }}>{copied ? 'Link copied ✓' : 'Copy share link'}</button>
          </div>
        </div>
      )}

      {/* Recent history — collapsed by default. The balance and how to earn it
          are what people come for; the ledger is for checking a specific entry,
          which is a rarer visit. Left open it pushed the sections below it off
          the first screen on a phone. */}
      {(data.history?.length ?? 0) > 0 && (
        <div className="card" style={{ padding: '8px 24px 12px', border: '1px solid var(--line)', borderTop: 'none', borderRadius: '0 0 var(--r-lg) var(--r-lg)', boxShadow: 'none' }}>
          <button
            onClick={() => setHistoryOpen(o => !o)}
            aria-expanded={historyOpen}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
              width: '100%', padding: '10px 0', background: 'none', border: 'none', cursor: 'pointer',
              fontSize: 13, fontWeight: 600, color: 'var(--ink-2)',
            }}
          >
            <span>Points history <span style={{ color: 'var(--ink-4)', fontWeight: 500 }}>({data.history!.length})</span></span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
              style={{ color: 'var(--ink-4)', transform: historyOpen ? 'rotate(180deg)' : undefined, transition: 'transform .18s' }}>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          {historyOpen && (
            /* Four rows tall, then it scrolls. A ledger grows without limit —
               every order, review, referral and expiry — and left unbounded it
               would push the whole page down the longer someone stays a
               customer. The height is set in CSS (.loyalty-history) so it can be
               measured against a real row rather than guessed at here. */
            <div className="loyalty-history">
              {data.history!.map((h, i) => (
                /* Every row gets a separator, including the first: there is a
                   toggle above it to divide from. */
                <div key={i} className="loyalty-history-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 0', borderTop: '1px solid var(--line-2)', fontSize: 13 }}>
                  <span style={{ color: 'var(--ink-2)' }}>{LEDGER_LABEL[h.type] || h.type}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-4)' }}>{new Date(h.created_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}</span>
                    <span className="mono" style={{ fontWeight: 700, minWidth: 48, textAlign: 'right', color: h.points >= 0 ? 'var(--forest)' : 'var(--ink-3)' }}>{h.points >= 0 ? '+' : ''}{h.points}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <p style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 8, textAlign: 'center' }}>
        {!!data.maxRedeemPct && data.maxRedeemPct < 100 &&
          `Points cover up to ${data.maxRedeemPct}% of an order. `}
        Points expire after 12 months of account inactivity. Any order keeps them.
      </p>
    </div>
  );
}

/**
 * A stored value shown as text, for the read-only view of the details form.
 *
 * Module scope, not inside the component: a component declared during render is
 * a new type on every render, so React unmounts and remounts the whole subtree
 * each time — losing focus and any state inside it.
 *
 * Padded to the height of the input it stands in for, so switching into Edit
 * doesn't shift the page under the customer's thumb.
 */
function ReadRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>{label}</span>
      <p style={{ fontSize: 15, color: 'var(--ink)', padding: '11px 0', margin: 0, wordBreak: 'break-word' }}>{value}</p>
    </div>
  );
}

/**
 * Name, email and password — one form, one Save button.
 *
 * They were two sections with a button each, which asked the customer to notice
 * that changing their name and changing their password were separate errands.
 * They aren't; they're both "my account details".
 *
 * ## Read-only until Edit, then Save only once something changed
 *
 * At rest the details are text, not form fields — a page of inputs reads as work
 * waiting to be done when the customer only came to check their email address.
 * Edit turns them into fields; Save appears from the first actual change, and
 * Cancel puts everything back.
 *
 * Save is absent rather than disabled: a visible Save on an unchanged form is a
 * control that does nothing, and a disabled one invites a tap that gives no
 * feedback.
 *
 * ## Password is validated before anything is written
 *
 * Order matters here. If the profile update ran first and the password was then
 * rejected — too short, mismatched, or found in a breach — the customer would be
 * told the save failed while their name had in fact already changed. Everything
 * that can be checked locally is checked first, so a failure means nothing
 * happened at all.
 */
function AccountDetailsSection({ user, onUpdate }: { user: User; onUpdate: (u: User) => void }) {
  // What's currently stored, as far as this form knows. Updated on a successful
  // save so the button disappears afterwards — an email change in particular
  // doesn't land on `user` until the customer confirms it from their inbox, so
  // comparing against `user.email` would leave Save on screen indefinitely.
  const [baseName, setBaseName] = useState(user.user_metadata?.full_name || '');
  const [baseEmail, setBaseEmail] = useState(user.email || '');

  const [name, setName] = useState(baseName);
  const [email, setEmail] = useState(baseEmail);
  const [newPw, setNewPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(false);

  const nameChanged = name.trim() !== baseName;
  const emailChanged = email.trim() !== baseEmail;
  const wantsPassword = newPw.length > 0 || confirm.length > 0;
  const dirty = nameChanged || emailChanged || wantsPassword;

  const save = async () => {
    setErr(''); setMsg('');

    // Everything checkable without a network call, before any write.
    if (wantsPassword) {
      if (newPw.length < MIN_PASSWORD) { setErr(`Password must be at least ${MIN_PASSWORD} characters.`); return; }
      if (newPw !== confirm) { setErr("Passwords don't match."); return; }
    }

    setSaving(true);

    if (wantsPassword) {
      // Checked against HaveIBeenPwned before anything is written, for the same
      // reason as above. Fails open on a timeout — see src/lib/password.ts.
      const leaked = await leakedPasswordError(newPw);
      if (leaked) { setErr(leaked); setSaving(false); return; }
    }

    const done: string[] = [];

    if (nameChanged || emailChanged) {
      const updates: { data?: object; email?: string } = {};
      if (nameChanged) updates.data = { full_name: name.trim() };
      if (emailChanged) updates.email = email.trim();
      const { data, error } = await supabase.auth.updateUser(updates);
      if (error) { setErr(error.message); setSaving(false); return; }
      if (nameChanged) { setBaseName(name.trim()); done.push('Profile saved.'); }
      if (emailChanged) { setBaseEmail(email.trim()); done.push('Confirmation email sent to your new address.'); }
      if (data.user) onUpdate(data.user);
    }

    if (wantsPassword) {
      const { error } = await supabase.auth.updateUser({ password: newPw });
      // Reported plainly rather than rolled back: the profile change above is
      // already saved and is not wrong, so undoing it would be the surprise.
      if (error) { setErr(`Password not changed: ${error.message}`); setSaving(false); return; }
      setNewPw(''); setConfirm('');
      done.push('Password updated.');
    }

    setMsg(done.join(' '));
    setSaving(false);
    setEditing(false);
  };

  // Cancel restores what was stored. Without this a customer who typed a new
  // email, thought better of it and tapped Cancel would find it still sitting
  // there the next time they opened Edit.
  const cancel = () => {
    setName(baseName); setEmail(baseEmail);
    setNewPw(''); setConfirm('');
    setErr(''); setMsg('');
    setEditing(false);
  };

  return (
    <div>
      {/* The header row spans the full column so Update lines up with
          "+ Add address" in the section below it. The 480px cap is on the
          CONTENT, not the section — as an outer wrapper it stopped the header
          early and left the button stranded mid-page while the one under it sat
          against the right edge. */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 24 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700 }}>Profile</h2>
        {!editing && (
          <button className="btn btn-ghost btn-sm" onClick={() => { setEditing(true); setMsg(''); setErr(''); }}>
            Update
          </button>
        )}
      </div>

      <div style={{ maxWidth: 480 }}>
      {!editing ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <ReadRow label="Full name" value={baseName || '—'} />
          <ReadRow label="Email address" value={baseEmail} />
          {/* A row rather than nothing: its absence would read as "this account
              has no password", and it is where someone looks to change one. */}
          <ReadRow label="Password" value="••••••••" />
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <label>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>Full name</span>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Your name"
                autoFocus style={inputStyle} />
            </label>
            <label>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>Email address</span>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"
                style={inputStyle} />
              <span style={{ fontSize: 12, color: 'var(--ink-4)', marginTop: 4, display: 'block' }}>Changing email sends a confirmation to your new address.</span>
            </label>
          </div>

          <h3 style={{ fontSize: 15, fontWeight: 700, margin: '30px 0 6px' }}>Change password</h3>
          <p style={{ fontSize: 12.5, color: 'var(--ink-4)', marginBottom: 18 }}>Leave blank to keep your current one.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <label>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>New password</span>
              <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)} placeholder={`At least ${MIN_PASSWORD} characters`}
                style={inputStyle} />
            </label>
            <label>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>Confirm new password</span>
              <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Repeat password"
                onKeyDown={e => e.key === 'Enter' && dirty && save()}
                style={inputStyle} />
            </label>
          </div>
        </>
      )}

      {msg && <p style={{ fontSize: 13, color: 'var(--forest)', margin: '18px 0 0' }}>{msg}</p>}
      {err && <p style={{ fontSize: 13, color: 'var(--warn)', margin: '18px 0 0' }} role="alert">{err}</p>}

      {editing && (
        <div style={{ display: 'flex', gap: 10, marginTop: 22, flexWrap: 'wrap' }}>
          {/* Save appears from the first real change — see the note above. */}
          {dirty && (
            <button className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          )}
          <button className="btn btn-ghost" onClick={cancel} disabled={saving}>Cancel</button>
        </div>
      )}
      </div>
    </div>
  );
}

/**
 * Saved products, for a signed-in customer.
 *
 * The list itself lives in the device store and is mirrored to the account by
 * FavoritesSync — so this reads exactly what the heart on any product writes,
 * rather than fetching a second, separately-fetched copy that could disagree
 * with the filled hearts on the shop grid.
 */
function SavedSection() {
  const ids = useFavorites(s => s.ids);
  const clear = useFavorites(s => s.clear);
  const hydrated = useHydrated();
  // Seeded from the built-in catalogue so it renders immediately and still works
  // if /api/products is down — same pattern as /shop.
  const [products, setProducts] = useState<Product[]>(PRODUCTS);

  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setProducts(d.products); })
      .catch(() => { /* built-in catalogue is a fine fallback */ });
  }, []);

  // In saved order (newest first), not catalogue order. Ids that no longer
  // resolve are dropped rather than rendered as a gap — a product can be retired
  // after someone saved it.
  const saved = ids.map(id => products.find(p => p.id === id)).filter((p): p is Product => !!p);

  // Nothing until the persisted list has rehydrated, or the empty state flashes
  // for everyone who has saved something.
  if (!hydrated) return null;

  if (saved.length === 0) {
    return (
      <div className="card" style={{ padding: '40px 24px', textAlign: 'center' }}>
        <p style={{ fontSize: 15, marginBottom: 6 }}>You haven&apos;t saved anything yet.</p>
        <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 22 }}>
          Tap the heart on any product to keep it here. Saved products stay with your
          account, so they&apos;re on every device you sign in on.
        </p>
        <Link href="/shop" className="btn btn-primary">Browse the shop</Link>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 18, flexWrap: 'wrap' }}>
        <p style={{ fontSize: 13.5, color: 'var(--ink-3)' }}>
          {saved.length} saved {saved.length === 1 ? 'product' : 'products'} · saved to your account
        </p>
        <button className="btn btn-ghost btn-sm" onClick={clear}>Clear all</button>
      </div>
      {/* Same grid as /shop — `shop-grid` carries the mobile column rules. */}
      <div className="shop-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 20 }}>
        {saved.map(p => <ProductCard key={p.id} p={p} href={`/product/${p.id}`} />)}
      </div>
    </div>
  );
}

const PROVINCES = ['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT'];
const BLANK_ADDR: Omit<SavedAddress, 'id'> = { label: 'Home', name: '', street: '', city: '', province: 'BC', postal: '', phone: '' };

function AddressesSection({ user, onUpdate }: { user: User; onUpdate: (u: User) => void }) {
  const [addresses, setAddresses] = useState<SavedAddress[]>(user.user_metadata?.addresses || []);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<SavedAddress, 'id'>>(BLANK_ADDR);
  const [saving, setSaving] = useState(false);
  const [postalError, setPostalError] = useState('');

  const persist = useCallback(async (list: SavedAddress[]) => {
    setSaving(true);
    const { data, error } = await supabase.auth.updateUser({ data: { addresses: list } });
    if (!error) {
      setAddresses(list);
      if (data.user) onUpdate(data.user);
    }
    setSaving(false);
    return !error;
  }, [onUpdate]);

  // Both clear the error, or a rejection from the last address opens on the
  // next one and blames a field nobody has touched yet.
  const openAdd = () => { setForm(BLANK_ADDR); setEditId(null); setPostalError(''); setShowForm(true); };
  const openEdit = (a: SavedAddress) => { setForm({ label: a.label, name: a.name, street: a.street, city: a.city, province: a.province, postal: a.postal, phone: a.phone || '' }); setEditId(a.id); setPostalError(''); setShowForm(true); };

  const submit = async () => {
    if (!form.name || !form.street || !form.city || !form.postal) return;
    // A saved address feeds straight into checkout, so an incomplete postal
    // code saved here becomes a checkout that refuses an address the customer
    // has used before — with the rejection appearing at the till rather than
    // where the address was entered. Same three-character autofill the client
    // reported on 2026-09-10; caught at the point of entry as well.
    if (!isCanadianPostal(form.postal)) {
      setPostalError('Please enter the full postal code, like V6B 1A1');
      return;
    }
    // Same reason, one field along: the province is what sets the tax rate at
    // checkout, so an address saved with the wrong one is a wrong tax bill
    // every time it is reused — and the rejection would otherwise land at the
    // till rather than here, where it was typed.
    const should = provinceMismatch(form.province, form.postal);
    if (should) {
      setPostalError(`${form.postal.trim().toUpperCase()} is in ${should}, but this address says ${String(form.province || '').trim().toUpperCase()}. Please pick the province that matches.`);
      return;
    }
    setPostalError('');
    const list = editId
      ? addresses.map(a => a.id === editId ? { ...form, id: editId } : a)
      : [...addresses, { ...form, id: Date.now().toString() }];
    const ok = await persist(list);
    if (ok) { setShowForm(false); setEditId(null); }
  };

  const remove = async (id: string) => {
    await persist(addresses.filter(a => a.id !== id));
  };

  const f = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(prev => ({ ...prev, [field]: e.target.value }));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700 }}>Saved addresses</h2>
        {!showForm && (
          <button className="btn btn-ghost btn-sm" onClick={openAdd}>+ Add address</button>
        )}
      </div>

      {addresses.length === 0 && !showForm && (
        <div className="card" style={{ padding: '40px 24px', textAlign: 'center', color: 'var(--ink-3)' }}>
          <p style={{ marginBottom: 16 }}>No saved addresses yet.</p>
          <button className="btn btn-primary btn-sm" onClick={openAdd}>Add your first address</button>
        </div>
      )}

      {addresses.length > 0 && !showForm && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14, marginBottom: 16 }}>
          {addresses.map(addr => (
            <div key={addr.id} className="card" style={{ padding: '18px 20px', position: 'relative' }}>
              <p style={{ fontSize: 11, fontWeight: 700, fontFamily: 'var(--mono)', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--forest)', marginBottom: 8 }}>{addr.label}</p>
              <p style={{ fontWeight: 600, fontSize: 14, color: 'var(--ink)', marginBottom: 4 }}>{addr.name}</p>
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)' }}>{addr.street}</p>
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)' }}>{[addr.city, addr.province, addr.postal].filter(Boolean).join(', ')}</p>
              <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                <button className="btn btn-ghost btn-sm" style={{ fontSize: 12 }} onClick={() => openEdit(addr)}>Edit</button>
                <button className="btn btn-ghost btn-sm" style={{ fontSize: 12, color: 'var(--warn)' }} onClick={() => remove(addr.id)} disabled={saving}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="card" style={{ padding: '24px', maxWidth: 480 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 20 }}>{editId ? 'Edit address' : 'New address'}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Label</span>
              <select value={form.label} onChange={f('label')} style={inputStyle}>
                {['Home', 'Work', 'Other'].map(l => <option key={l}>{l}</option>)}
              </select>
            </label>
            <label>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Full name</span>
              <input value={form.name} onChange={f('name')} placeholder="Name on package" style={inputStyle} />
            </label>
            <label>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Street address</span>
              <input value={form.street} onChange={f('street')} placeholder="123 Main St" style={inputStyle} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <label>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>City</span>
                <input value={form.city} onChange={f('city')} placeholder="Vancouver" style={inputStyle} />
              </label>
              <label>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Province</span>
                <select value={form.province} onChange={f('province')} style={inputStyle}>
                  {PROVINCES.map(p => <option key={p}>{p}</option>)}
                </select>
              </label>
              <label>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Postal</span>
                <input value={form.postal} onChange={f('postal')} placeholder="V6B 1A1" style={{ ...inputStyle, textTransform: 'uppercase' }} />
                {/* Deliberately NOT a disabled Save button: the field looks
                    filled to someone whose browser typed three characters into
                    it, so a button that does nothing reads as a broken page.
                    Say what is wrong instead. */}
                {postalError && (
                  <span role="alert" style={{ fontSize: 11.5, color: 'var(--forest-text)', display: 'block', marginTop: 4 }}>
                    {postalError}
                  </span>
                )}
              </label>
            </div>
            <label style={{ display: 'block' }}>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Phone</span>
              <input value={form.phone || ''} onChange={f('phone')} placeholder="(250) 555-0134" type="tel" style={inputStyle} />
              {/* Not required here, unlike checkout: an address saved without one
                  is still a useful address, and the customer is asked again at
                  checkout where it actually matters. */}
              <span style={{ fontSize: 11.5, color: 'var(--ink-4)', display: 'block', marginTop: 4 }}>
                Used by the courier if there&apos;s a problem delivering. Saved here so you don&apos;t retype it.
              </span>
            </label>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-primary btn-sm" onClick={submit} disabled={saving || !form.name || !form.street || !form.city || !form.postal}>
                {saving ? 'Saving…' : editId ? 'Save changes' : 'Add address'}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => { setShowForm(false); setEditId(null); }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main page ───────────────────────────────────────────────────────────────

export default function AccountPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  // `?tab=saved` opens straight on that section. /favorites redirects here, so
  // without this a bookmarked saved-products link would land on Orders and look
  // like the list was lost.
  //
  // Read off `window` rather than useSearchParams, which forces the whole route
  // under a Suspense boundary during static rendering. The initialiser also runs
  // on the server, hence the guard — and there is no hydration mismatch to worry
  // about, because nothing renders `tab` until `user` is set, which is always
  // after mount.
  const [tab, setTab] = useState<AccountTab>(() => {
    if (typeof window === 'undefined') return 'orders';
    const wanted = new URLSearchParams(window.location.search).get('tab');
    return wanted === 'saved' || wanted === 'profile' ? wanted : 'orders';
  });

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { router.push('/account/login'); return; }
      setUser(session.user);
      setLoading(false);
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

  if (!user) return null;

  // Three tabs, not five. Password and addresses are account settings that live
  // under Profile — which is also what makes the plain strip fit a phone without
  // scrolling, a grid, or a drill-down menu. Fewer destinations beat a cleverer
  // way of showing too many.
  const TABS: { id: AccountTab; label: string }[] = [
    { id: 'orders',  label: 'Orders' },
    { id: 'saved',   label: 'Saved' },
    { id: 'profile', label: 'Profile' },
  ];


  return (
    <ErrorBoundary>
      <div className="wrap" style={{ padding: '48px 32px 80px' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 36, flexWrap: 'wrap', gap: 16 }}>
          <div>
            <p className="eyebrow" style={{ marginBottom: 8 }}>Account</p>
            <h1 className="display" style={{ fontSize: 'clamp(1.8rem, 4vw, 2.5rem)', fontWeight: 700 }}>
              {user.user_metadata?.full_name || user.email}
            </h1>
          </div>
          <button onClick={handleSignOut} className="btn btn-ghost" style={{ fontSize: 14 }}>Sign out</button>
        </div>

        {/* Loyalty balance */}
        <LoyaltyCard />

        {/* Tabs */}
        {/* Classes, not inline styles: the mobile layout is a media query, and a
            media query cannot override an inline style. `aria-current` carries
            the selected state for assistive tech AND is the styling hook, so the
            two can't drift apart. */}
        <nav className="acct-tabs" aria-label="Account sections">
          {TABS.map(t => (
            <button
              key={t.id}
              className="acct-tab"
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {/* Content */}
        {tab === 'orders' && <OrdersSection user={user} />}
        {tab === 'saved'  && <SavedSection />}
        {tab === 'profile' && (
          /* Profile, password and addresses are one page: they're all "your
             account details", and splitting them across three tabs was what
             pushed the strip past the width of a phone. Name, email and password
             share a single form and a single Save; addresses stay separate
             because they save themselves as you add or remove one. */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
            <AccountDetailsSection user={user} onUpdate={setUser} />
            <div style={{ borderTop: '1px solid var(--line-2)', paddingTop: 36 }}>
              <AddressesSection user={user} onUpdate={setUser} />
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}

// ── Shared helpers ───────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14,
  border: '1px solid var(--line)', borderRadius: 'var(--r-sm)',
  background: 'var(--paper)', color: 'var(--ink)', outline: 'none', boxSizing: 'border-box',
};

function StatusPill({ type, label }: { type: 'paid' | 'pending' | 'shipped' | 'processing'; label: string }) {
  const styles: Record<string, { bg: string; color: string }> = {
    paid:       { bg: 'rgba(30,107,74,0.12)', color: 'var(--forest)' },
    pending:    { bg: 'var(--warn-bg)', color: 'var(--warn)' },
    shipped:    { bg: 'rgba(30,107,74,0.12)', color: 'var(--forest)' },
    processing: { bg: 'var(--line-2)', color: 'var(--ink-3)' },
  };
  const s = styles[type] || styles.processing;
  return (
    <span style={{ padding: '4px 10px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 600, background: s.bg, color: s.color }}>
      {label}
    </span>
  );
}

// Re-exported so `account/orders/[id]` keeps its existing import path while
// the implementation lives in one place.
export { trackingUrl };
