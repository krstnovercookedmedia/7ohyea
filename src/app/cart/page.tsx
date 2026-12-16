'use client';

import { useState, useEffect, useId, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { removedNotice } from '@/lib/cartPrune';
import { funnel, signups } from '@/lib/track';
import { ecommerce } from '@/lib/gaEcommerce';
import { markSubscribed } from '@/lib/newsletterClient';
import PostOrderInvite from '@/components/PostOrderInvite';
import { getAttribution } from '@/lib/attribution';
// ⚠️ No `PRODUCTS` here on purpose. The bundled catalogue is the store's
// starting value and its outage fallback; a second reference to it on this page
// is how the cart ended up pricing its rows and its subtotal from two different
// lists. Read `catalog` off `useCart` instead.
import { packPrice, packTierLabel } from '@/lib/products';
import type { Product } from '@/lib/products';
import { calcTax } from '@/lib/tax';
import { FLAT_RATE_FALLBACK } from '@/lib/shippingRates';
// Import-free by design — see the header of shipServices.ts. Pulling this from
// shipping.ts instead would ship the whole carrier integration to every visitor.
import { carrierNote } from '@/lib/shipServices';
import { isCanadianPostal, provinceMismatch } from '@/lib/postal';
import { isValidPhone, normalizePhone } from '@/lib/phone';
import DiscreetPackaging from '@/components/DiscreetPackaging';
import CartRating from '@/components/CartRating';
import { supabase } from '@/lib/supabase';
import { SITE } from '@/config/site';
import CopyField from '@/components/CopyField';
import { ETRANSFER_MEMO_LEAD, etransferMemoBody, ETRANSFER_MEMO_ACK_LABEL, ETRANSFER_MEMO_ACK_ERROR, ETRANSFER_MEMO_ACK_BUTTON } from '@/lib/etransferMemoNotice';
import { ETRANSFER_ADDRESS_IS_NEW, ETRANSFER_NEW_LABEL, NEW_CHIP } from '@/lib/etransferNotice';
import { paymentMethodColor } from '@/lib/paymentMethod';
import SquareCardForm, { type SquareCardHandle, type SquareFormStatus } from '@/components/SquareCardForm';
import { billingContactFor, verifyAmount } from '@/lib/squareBilling';
import { ETRANSFER_QUESTION_LABEL, ETRANSFER_ANSWER_LABEL, ETRANSFER_SECURITY_NOTE, etransferNoticeFor } from '@/lib/etransferPayment';
import { useEtransferPayment } from '@/lib/useEtransferPayment';
import { ETRANSFER_BANNER_ENABLED, ETRANSFER_BANNER_LEAD, etransferBannerText } from '@/lib/etransferBanner';
import PayByCardButton from '@/components/PayByCardButton';
import { fetchWithTimeout } from '@/lib/fetchTimeout';
import { SIGNUP_BENEFIT, SIGNUP_FINE_PRINT } from '@/lib/signupCopy';
import NewsletterInline from '@/components/NewsletterInline';
// Import-free module, deliberately — see the note at the top of src/lib/fx.ts.
import { usdFromCad, fxDateLabel } from '@/lib/fx';

// Crypto wallets shown on the payment screen. LEAVE EMPTY until you paste your
// REAL receiving addresses — a wrong/placeholder address would send customer
// funds to the void. Add entries and the crypto option appears automatically.
const CRYPTO_WALLETS: { label: string; symbol: string; network?: string; address: string }[] = [
  // ⚠ VERIFY THIS ADDRESS YOURSELF before relying on it — transcribed from a
  // screenshot; a single wrong character sends customer funds somewhere
  // unrecoverable. Cross-check every character against your own wallet.
  { label: 'USDC', symbol: 'USDC', network: 'Ethereum (ERC-20)', address: '0x926725f6D1C5A6e46CDe432BF9f08D426C7B68fB' },
];

// Sample wallets shown ONLY in the ?preview=pay demo (never on a real order),
// so the crypto layout can be previewed without risking real customer funds.
const DEMO_CRYPTO_WALLETS = [
  { label: 'Bitcoin', symbol: 'BTC', network: 'Bitcoin network', address: 'bc1qexampleexampleexampleexampleexample0demo' },
  { label: 'USDT', symbol: 'USDT', network: 'Tron (TRC-20)', address: 'TExampleExampleExampleExampleExampleDemo' },
];

function CryptoRow({ w }: { w: { label: string; symbol: string; network?: string; address: string } }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ padding: '12px 16px', background: 'var(--paper-2)', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        {/* "USDC (USDC)" — the label and the symbol are the same string for
            every real wallet here, so the parenthetical said nothing and pushed
            the network onto a second line on a phone, which is the one part of
            this row worth reading. Kept for a wallet where they differ
            ("Bitcoin (BTC)"). */}
        <span style={{ fontSize: 11, color: 'var(--ink-4)', fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
          {w.label}{w.symbol && w.symbol !== w.label ? ` (${w.symbol})` : ''}{w.network ? ` · ${w.network}` : ''}
        </span>
        <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(w.address); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch {} }}
          style={{ fontSize: 12, color: copied ? 'var(--forest)' : 'var(--ink-3)', border: '1px solid var(--line)', borderRadius: 99, padding: '3px 10px' }}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="mono" style={{ fontSize: 13, fontWeight: 700, wordBreak: 'break-all' }}>{w.address}</div>
    </div>
  );
}

interface SavedAddress {
  id: string;
  label: string;
  name: string;
  street: string;
  /** Optional; older saved addresses predate the field and simply have none. */
  unit?: string;
  city: string;
  province: string;
  postal: string;
  phone?: string;
}

type PaymentMethod = 'card' | 'debit' | 'etransfer' | 'crypto';

interface OrderForm {
  name: string;
  email: string;
  phone: string;
  address: string;
  /**
   * Apartment, unit, suite or buzzer. Optional, and NOT validated — a plain
   * house has none, so requiring it would block most orders, and there is no
   * format to check against ("Apt 4", "#12", "Unit B — buzz 204" are all real).
   *
   * It travels to the carrier as the address's second line, which is the field
   * couriers actually read. Without it a parcel for a fourth-floor apartment
   * reaches the building and stops.
   */
  unit: string;
  /**
   * Anything the customer wants the shop to know — "leave with the concierge",
   * "please double-bag", "it's a gift". Optional prose, capped at 500.
   *
   * ⚠️ A note to the SHOP, not to the courier. Nothing sends it to Shippo or
   * ClickShip: their delivery-instruction fields differ in support and length,
   * and a note that silently never reaches the driver is worse than no field.
   * The hint under the box says so, because a customer who writes "buzz 204"
   * expecting the driver to read it has been misled by the field's existence.
   */
  notes: string;
  city: string;
  province: string;
  postal: string;
  /**
   * Newsletter opt-in.
   *
   * 🔴 **Starts FALSE and the box is rendered unticked.** Canada's anti-spam
   * law requires express consent, and a pre-ticked box is not consent under
   * it — so this default is a legal requirement, not a styling preference.
   */
  subscribe: boolean;
  paymentMethod: PaymentMethod;
}

interface EtransferOrder {
  orderNumber: string;
  total: number;
  email: string;
  method?: string;
  /** Whether the checkout newsletter box was ticked. Absent on an order saved
   *  before this existed — which is NOT the same as false: see PostOrderInvite. */
  subscribed?: boolean;
  /** The card was charged at checkout. Absent on every order placed before
   *  Square went native, and on every e-Transfer and crypto order — which is
   *  why the pay panels below check it rather than assuming. */
  paid?: boolean;
  /**
   * 🔴 Why the card was not charged, in the customer's own terms.
   *
   * The confirmation screen is a DIFFERENT screen from the one carrying
   * `formError`, so a decline written there is set and never rendered — which
   * is exactly what happened: somebody whose card was refused read "Order
   * confirmed · Complete your payment below" with nothing saying their card
   * had been declined, and the obvious reading is that the card form is
   * broken. It rides on the order so it survives the screen change, and the
   * reload below.
   */
  payError?: string;
}

/**
 * A placed order being held while the customer fixes a refused card.
 *
 * 🔴 `sig` is what makes reuse SAFE. Keyed on the total alone, an order placed
 * before the customer corrected a typo'd email address would be reused — the
 * screen showing the new address while the row, the receipt and the admin kept
 * the old one. Anything that changes what the order IS invalidates the hold,
 * and a fresh order is placed instead; the abandoned one is an ordinary unpaid
 * order.
 */
type Held = { orderNumber: string; total: number; sig: string };

/**
 * 🔴 A card charge that is skipped BEFORE `/api/square/pay` leaves no trace on
 * the server at all — no request, no log, no `error_log` row — so the browser
 * holds the only evidence it ever happened.
 *
 * That cost a round of diagnosis on ORD-MWZB1K99: the order looked identical
 * to one placed by e-Transfer, and the only way to tell the two apart was that
 * Vercel's runtime logs were empty. Same argument the `auth-reset` scope on
 * `/api/report` already makes for the password-reset mail.
 *
 * ⚠️ Best-effort and unawaited: this runs while the customer is being shown
 * their confirmation, and a reporting failure must never delay or break that.
 */
function reportCardSkip(reason: string, orderNumber: string) {
  try {
    void fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // `kind` is forced into the `client.*` namespace by the route, so this
      // cannot forge a report that looks like it came from a server path.
      body: JSON.stringify({ kind: 'card', message: `card charge skipped: ${reason}`, path: `order ${orderNumber}` }),
    }).catch(() => {});
  } catch {}
}

function StepBar({ step }: { step: 'cart' | 'checkout' }) {
  const steps = ['Cart', 'Shipping & Payment'];
  const current = step === 'cart' ? 0 : 1;
  return (
    <div style={{ display: 'flex', alignItems: 'center', marginBottom: 36 }}>
      {steps.map((s, i) => (
        <div key={s} style={{ display: 'flex', alignItems: 'center', flex: i < steps.length - 1 ? 'none' : 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{
              width: 26, height: 26,
              borderRadius: '50%',
              background: i <= current ? 'var(--forest)' : 'var(--line)',
              color: i <= current ? '#fff' : 'var(--ink-4)',
              display: 'grid', placeItems: 'center',
              fontSize: 11, fontWeight: 700,
              flexShrink: 0,
              transition: 'all .2s',
            }}>
              {i < current ? (
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6L9 17l-5-5"/>
                </svg>
              ) : i + 1}
            </div>
            <span style={{
              fontSize: 13, fontWeight: i === current ? 600 : 400,
              color: i === current ? 'var(--ink)' : i < current ? 'var(--forest)' : 'var(--ink-4)',
            }}>{s}</span>
          </div>
          {i < steps.length - 1 && (
            <div style={{
              height: 1, width: 48, margin: '0 14px',
              background: i < current ? 'var(--forest)' : 'var(--line)',
              transition: 'background .3s',
            }} />
          )}
        </div>
      ))}
    </div>
  );
}

function IconCard() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
    </svg>
  );
}

function IconTransfer() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="5" width="20" height="14" rx="2"/><path d="M16 2l4 3-4 3M8 22l-4-3 4-3"/>
    </svg>
  );
}

interface PromoApplied { id: string; code: string; type: string; value: number; savings: number }
interface LiveRate { provider: 'shippo' | 'clickship'; id: string; carrier: string; service: string; amount: number; currency: string; days: number | null }

/**
 * A cart line's product photo.
 *
 * The cart used to render the striped `.ph` placeholder with a "7OH" mark for
 * every line whether or not the product had a photo — so the one screen where a
 * customer confirms what they are about to pay for showed no picture of it.
 *
 * Plain <img>, not next/image, and deliberately: `products.img` is a free-text
 * field in /admin, and next/image THROWS at runtime for a host that isn't in
 * `remotePatterns`. On a product card that costs a card; here it would take
 * checkout down over a typo. At 64px there is nothing for the optimiser to do
 * anyway. Same reasoning as the admin editor's thumbnail.
 *
 * Falls back to the placeholder on an empty value AND on a load failure, so a
 * dead URL degrades to what was there before rather than an empty box.
 */
function LineThumb({ product, size = 64 }: { product: Product; size?: number }) {
  const [failed, setFailed] = useState(false);
  const src = (product.img || '').trim();

  return (
    <div className={`ph ${product.tone}`} style={{
      width: size, height: size, borderRadius: 'var(--r)', flexShrink: 0, position: 'relative',
    }}>
      {src && !failed ? (
        // alt is empty on purpose: the product name sits immediately beside this
        // in the same row, and a screen reader announcing it twice is noise.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <div className="ph-mark"><span style={{ fontSize: size < 48 ? 7 : 9 }}>7OH</span></div>
      )}
    </div>
  );
}

/**
 * "We removed N items" — shown after the store drops lines it cannot price.
 *
 * Said out loud rather than done silently: an item vanishing with no
 * explanation reads as the site having lost the cart, and the customer either
 * re-adds it or stops trusting the basket. Rendered in the normal cart AND in
 * the empty state, because a cart that held only retired products becomes empty
 * — which is the one case where the removal most needs explaining.
 */
function RemovedNotice({ n }: { n: number }) {
  return (
    <div
      role="status"
      style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 16px', background: 'var(--warn-bg)', borderRadius: 'var(--r-sm)', marginBottom: 16, fontSize: 13, color: 'var(--warn)', textAlign: 'left' }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }}>
        <path d="M12 2L2 20h20L12 2z"/><path d="M12 9v5M12 17h.01"/>
      </svg>
      <span>{removedNotice(n)}</span>
    </div>
  );
}

/** What customers save the e-Transfer contact as (upper case, like the rest of the notice). */
const ET_CONTACT_NAME = 'EMBER PEAKS';

export default function CartPage() {
  const {
    items: cartItems, buyNow, removeItem, setQty, clearCart, clearBuyNow, totalFor,
    removedUnavailable,
    // 🔴 THE CATALOGUE COMES FROM THE STORE, and this page must never keep its
    // own copy. `totalFor` prices from `useCart`'s catalogue, so a second list
    // held here means the ROWS and the SUBTOTAL are priced off different data —
    // which is exactly what a customer photographed on 2026-09-28: one line
    // reading $178.50 above a subtotal of $300.00, with the tax and the total
    // both computed from the $300. See the note on `catalog` in cart.ts.
    catalog, setCatalog,
  } = useCart();

  // Everything below prices, quotes, displays and submits `items`. In express
  // mode that is the single buy-now line and the saved cart is untouched; in
  // normal mode it is the cart. Deriving it here rather than at ~15 call sites
  // is what keeps the two modes from drifting apart.
  //
  // 🔴 MEMOISED, and that is not tidiness — `[buyNow]` is a fresh array literal
  // on every render, and `items` is in the dependency list of two effects that
  // both SET STATE. So in express mode ("Buy it now") the sequence was: render →
  // effect re-runs → debounce → fetch → setState → render → effect re-runs →
  // fetch again, for ever. Live carrier rates were re-quoted every second or so
  // and the panel cycled "Getting live shipping rates…" → rates → and back,
  // which is exactly the reported "checkout rates keep flashing rates not
  // available". The abandoned-cart POST was on the same loop, firing every
  // 1.5s. The normal cart path was unaffected because zustand hands back a
  // stable array, which is why it only showed up on the express checkout.
  const items = useMemo(() => (buyNow ? [buyNow] : cartItems), [buyNow, cartItems]);
  const expressMode = !!buyNow;

  // Leaving the checkout ends the express purchase — otherwise the next visit
  // to /cart would show the buy-now item in place of the customer's real cart,
  // which looks exactly like the cart having been emptied. A refresh does not
  // run this, and should not: the mode is meant to survive one.
  useEffect(() => () => { useCart.getState().clearBuyNow(); }, []);
  // Re-fetch into the STORE, never into local state.
  //
  // 🔑 This is a RETRY, and that is the second half of the fix. `<CatalogSync/>`
  // fires once when the app mounts and its `useEffect` never runs again for the
  // life of the session — so one timed-out request on whatever page the customer
  // landed on left the store holding the bundled fallback **for ever**, with
  // nothing retrying and nothing reporting it. `fetchWithTimeout` gives up after
  // 4s, which on a cold start it really does. The cart is the one page where
  // that stale list costs money, so it asks again.
  //
  // ⚠️ `setCatalog` refuses an empty list (see cart.ts), so a failed read here
  // cannot empty the catalogue or prune the cart — it just leaves what is there.
  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setCatalog(d.products); })
      .catch(() => {});
  }, [setCatalog]);
  const [step, setStep] = useState<'cart' | 'checkout'>('cart');
  const [submitting, setSubmitting] = useState(false);
  // Separate from `errors`, which is per-field. Server and network failures used
  // to be written to errors.name, so an out-of-stock 409 ("Only 3 left of …")
  // rendered under the Full name input and marked a perfectly good name invalid
  // — and to a screen reader that IS a name error.
  const [formError, setFormError] = useState('');

  /**
   * 🔴 An order that is PLACED but whose card was refused, held so the customer
   * can fix the card without the store creating a second order.
   *
   * A declined card used to carry them straight to the confirmation screen,
   * which reads as the purchase having gone through and leaves fixing a typo'd
   * expiry date impossible. They stay on checkout now — and the moment that is
   * true, pressing Place order again must NOT place another order. This is what
   * stops it.
   *
   * ⚠️ `total` is kept with it, and a mismatch discards it. The cart is still
   * editable behind this screen, so a held order whose basket has since changed
   * describes a different purchase; re-placing is correct then, and reusing it
   * would charge the old amount for the new basket.
   *
   * ⚠️ A ref AND state, set together. The ref is what `handleCheckout` reads,
   * because a second click can land before React has re-rendered and a stale
   * closure there would place a duplicate order — the one thing this exists to
   * prevent. The state is only so the "pay another way" button can appear: a
   * ref change renders nothing.
   */
  const placedRef = useRef<Held | null>(null);
  const [heldOrder, setHeldOrder] = useState<Held | null>(null);
  const holdOrder = (v: Held | null) => {
    placedRef.current = v;
    setHeldOrder(v);
  };

  const [etransferOrder, setEtransferOrder] = useState<EtransferOrder | null>(null);
  // 🔴 TRUE ONLY IF THE CARD FIELDS ACTUALLY MOUNTED. Everything about the
  // native card flow hangs off this one flag, and it is set by the form
  // itself rather than from config — so with no credentials, or with sandbox
  // credentials on the live storefront, the form renders null, this stays
  // false, and checkout behaves byte-for-byte as it did before Square.
  // 🔴 A STATUS, not a boolean. `unavailable` (Square switched off for this
  // host) and `failed` (the form broke) look identical as "not ready", and
  // telling the first group their card form failed reached real customers on
  // 7ohyea.ca — see SquareFormStatus.
  const [cardStatus, setCardStatus] = useState<SquareFormStatus>('loading');
  const cardReady = cardStatus === 'ready';
  const cardRef = useRef<SquareCardHandle>(null);
  // 🔴 The e-Transfer security question/answer, editable in /admin → Emails.
  // Fetched on MOUNT rather than when the pay panel appears: the panel renders
  // after the order POST returns, so this has normally landed and the fields
  // are there on the first paint. `payReady` is what they render on — see
  // useEtransferPayment for why a value that appears late is fine and one that
  // rewrites itself under the customer is not.
  const { pay: etPay, ready: payReady } = useEtransferPayment();
  // The yellow "NEW e-Transfer details" box on the checkout step — the same
  // message as the site-wide bar, plus the address, which only this noindex
  // route may print. One switch: `ETRANSFER_BANNER_ENABLED`.
  const etDetailsBox = ETRANSFER_BANNER_ENABLED && payReady && !etPay.autodeposit ? (
    <div role="note" style={{
      padding: '14px 16px', background: '#ffd23f', color: '#1a1400',
      border: '2px solid #1a1400', borderRadius: 'var(--r-sm)',
      fontSize: 15, lineHeight: 1.45, fontWeight: 600, overflowWrap: 'anywhere',
    }}>
      <strong style={{ fontWeight: 900 }}>{ETRANSFER_BANNER_LEAD}</strong>{' '}
      {etransferBannerText(etPay, SITE.etransferEmail)}
    </div>
  ) : null;
  // 🔴 The memo rule, made impossible to confuse with the yellow details box
  // above it (owner, 2026-12-07): solid RED, larger type, a warning icon, a
  // gap, and — at checkout — a tickbox that holds Place order until it is
  // ticked. `onRed` is the payment panel after ordering, which sits on a red
  // card, so there it is white with red type instead (red on red would vanish).
  const [etAck, setEtAck] = useState(false);
  const renderEtMemoBox = (onRed: boolean, withTick: boolean) => (
    <div role="note" style={{
      padding: '16px 18px',
      background: onRed ? '#fff' : '#bf2220',
      color: onRed ? '#bf2220' : '#fff',
      border: onRed ? '4px solid #1a1400' : '4px solid #1a1400',
      borderRadius: 'var(--r-sm)',
      fontSize: 17, lineHeight: 1.45, fontWeight: 800, overflowWrap: 'anywhere',
    }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }}>
          <path d="M12 2L2 20h20L12 2z"/><path d="M12 9v5M12 17h.01"/>
        </svg>
        <span>
          <strong style={{ fontWeight: 900 }}>{ETRANSFER_MEMO_LEAD}</strong>{' '}
          {etransferMemoBody(ET_CONTACT_NAME)}
        </span>
      </div>
      {withTick && (
        <label style={{
          display: 'flex', gap: 12, alignItems: 'flex-start', marginTop: 14, padding: '12px 14px',
          background: '#fff', color: '#1a1400', borderRadius: 'var(--r-sm)', cursor: 'pointer',
          fontSize: 15, lineHeight: 1.4, fontWeight: 800,
        }}>
          <input
            type="checkbox"
            checked={etAck}
            onChange={e => setEtAck(e.target.checked)}
            style={{ width: 24, height: 24, flexShrink: 0, accentColor: '#bf2220', marginTop: 1 }}
          />
          <span>{ETRANSFER_MEMO_ACK_LABEL}</span>
        </label>
      )}
    </div>
  );
  // USD/CAD for the crypto screen's converted amount. `null` while unknown,
  // which is also the permanent state when /api/fx cannot answer — the crypto
  // block then asks the customer to convert the total themselves, exactly as it
  // did before. See src/lib/fx.ts.
  const [fx, setFx] = useState<{ cadPerUsd: number; date: string } | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof OrderForm, string>>>({});
  const [autoCheckout, setAutoCheckout] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [promoApplied, setPromoApplied] = useState<PromoApplied | null>(null);
  const [promoError, setPromoError] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [loyalty, setLoyalty] = useState<{ enabled: boolean; redeemRate: number; earnRate: number; balance: number; signedIn: boolean; minRedeem: number; maxRedeemPct: number }>({ enabled: false, redeemRate: 0.5, earnRate: 0, balance: 0, signedIn: false, minRedeem: 0, maxRedeemPct: 100 });
  const [pointsInput, setPointsInput] = useState('');
  const [pointsApplied, setPointsApplied] = useState(0);
  const [referralCode, setReferralCode] = useState('');
  // Is the loyalty program switched on at all? Separate from `loyalty.enabled`
  // below, which additionally requires the shopper to be signed in.
  const [programOn, setProgramOn] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedSavedId, setSelectedSavedId] = useState('');
  const [liveRates, setLiveRates] = useState<LiveRate[]>([]);
  /**
   * The signed quote that came back with `liveRates` — opaque here, and posted
   * with the order so the server can honour the price it already quoted instead
   * of asking the carriers a second time. See `src/lib/quoteToken.ts`.
   *
   * ⚠️ It is set and cleared in EVERY place `liveRates` is, and must stay that
   * way: a token left behind after the rates were cleared describes an address
   * the customer has since changed, and the server would refuse it and re-quote
   * — silently undoing the fix rather than failing. A test pins the two being
   * written the same number of times.
   */
  const [quoteToken, setQuoteToken] = useState('');
  const [selectedRateKey, setSelectedRateKey] = useState('');
  const [ratesLoading, setRatesLoading] = useState(false);
  // Distinguishes "not asked yet" from "asked and got nothing". Without it an
  // empty rate list silently becomes the flat $12 — which is below the real
  // carrier cost, so every such order quietly loses margin with no signal.
  const [ratesUnavailable, setRatesUnavailable] = useState(false);

  const [form, setForm] = useState<OrderForm>({
    name: '', email: '', phone: '', address: '', unit: '', notes: '', city: '', province: 'BC', postal: '',
    // Unticked. See OrderForm.subscribe — CASL, not taste.
    subscribe: false,
    paymentMethod: 'card',
  });
  const etAckMissing = form.paymentMethod === 'etransfer' && !etAck;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('checkout') === '1') setAutoCheckout(true);
    }
  }, []);

  // The USD/CAD rate, fetched ONLY once a crypto payment screen is on show —
  // there is no reason to ask for it while someone is shopping, and this is the
  // one screen that renders it.
  //
  // 🔴 Every failure path leaves `fx` null on purpose, including a rejected
  // response and a thrown fetch. The crypto block reads null as "we could not
  // convert" and falls back to asking the customer to do it, so a Bank of Canada
  // outage costs one convenience line rather than the payment screen. Never make
  // this set a guessed rate.
  useEffect(() => {
    if (!etransferOrder) return;
    if (etransferOrder.method && etransferOrder.method !== 'crypto') return;
    let live = true;
    (async () => {
      try {
        const res = await fetch('/api/fx');
        if (!res.ok) return;
        const d = await res.json();
        if (live && d?.ok && typeof d.cadPerUsd === 'number' && typeof d.date === 'string') {
          setFx({ cadPerUsd: d.cadPerUsd, date: d.date });
        }
      } catch { /* leave null — the block asks the customer to convert */ }
    })();
    return () => { live = false; };
  }, [etransferOrder]);

  // Keep the payment-instructions screen reachable: if the customer returns to
  // their order (e.g. after tapping "Pay by card"), re-show it. ?preview=pay
  // renders it with sample data so it can be viewed any time.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('preview') === 'pay') {
      setEtransferOrder({ orderNumber: 'ORD-PREVIEW', total: 36, email: 'you@example.com' });
      return;
    }
    if (params.get('order')) {
      try {
        const saved = localStorage.getItem('7oh_last_order');
        if (saved) {
          const o = JSON.parse(saved) as EtransferOrder;
          if (o?.orderNumber === params.get('order')) setEtransferOrder(o);
        }
      } catch {}
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return;
      const addresses: SavedAddress[] = session.user.user_metadata?.addresses ?? [];
      setSavedAddresses(addresses);
      if (session.user.email && !form.email) {
        setForm(p => ({ ...p, email: session.user.email ?? '' }));
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Jump straight to Shipping & Payment when arrived at from a "Buy it now"
  // button, which appends ?checkout=1.
  //
  // ONE-SHOT, and that is the whole point. While this stayed true, pressing
  // "← Back" set the step to 'cart' and this effect put it straight back to
  // 'checkout' on the next render. The button looked completely dead: there was
  // no way back to the cart short of reloading the page.
  //
  // The query string is dropped at the same time, so a reload — or the browser's
  // own back button — lands where you actually are instead of firing the jump
  // again.
  useEffect(() => {
    if (autoCheckout && items.length > 0 && step === 'cart') {
      setStep('checkout');
      setAutoCheckout(false);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('checkout');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    }
  }, [autoCheckout, items.length, step]);

  // Removing the last item from the summary while on the payment step would
  // otherwise leave the address form on screen with nothing to buy — the
  // empty-cart screen further down only renders on the 'cart' step.
  useEffect(() => {
    if (items.length === 0 && step === 'checkout') setStep('cart');
  }, [items.length, step]);

  // Loyalty: once we know the shopper is signed in, pull their live balance +
  // the admin-configured redeem rate. Guests get nothing back and see no points UI.
  //
  // The request goes out for guests too, which it did not used to. `programOn`
  // answers "does the loyalty program exist at all", and that is a different
  // question from "can this shopper redeem points" — the referral field is
  // filled in by the person being REFERRED, who is usually a new customer with
  // no account, while the payout lands on the referrer's account. Gating that
  // field on `loyalty.enabled` would have hidden it from every guest even with
  // the program switched on, which is most of the people it is for.
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      try {
        const res = await fetch('/api/loyalty', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(session ? { token: session.access_token } : {}),
        });
        const d = await res.json();
        setProgramOn(!!d?.enabled);
        if (d?.enabled && d?.signedIn) {
          // Fallbacks matter here: `earnRate: 1` promised a point per DOLLAR, ten
          // times the real rate, and `redeemRate: 0.05` valued points at a tenth of
          // what they're worth. Both were stale guesses. earnRate falls back to 0 so a
          // missing field shows no promise at all (the "you'll earn N points" note
          // is gated on > 0); redeemRate must stay non-zero because the redeemable
          // -points calculation divides by it.
          setLoyalty({ enabled: true, redeemRate: d.redeemRate || 0.5, earnRate: d.earnRate || 0, balance: d.balance || 0, signedIn: true, minRedeem: d.minRedeem || 0, maxRedeemPct: d.maxRedeemPct ?? 100 });
        }
      } catch {}
    });
  }, []);

  // Referral capture: a ?ref=CODE link (or a code saved from an earlier visit)
  // prefills the referral field so the referrer gets credited when this order is
  // paid. The buyer can still clear or change it.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const param = new URLSearchParams(window.location.search).get('ref');
      if (param) {
        const code = param.trim().toUpperCase().slice(0, 32);
        setReferralCode(code);
        localStorage.setItem('7oh_ref', code);
      } else {
        const saved = localStorage.getItem('7oh_ref');
        if (saved) setReferralCode(saved);
      }
    } catch {}
  }, []);

  // Abandoned-checkout capture: once the customer is on the checkout step with a
  // valid email and items, save their cart (debounced) so the recovery cron can
  // email them a $5 code if they don't complete the order.
  useEffect(() => {
    if (step !== 'checkout' || items.length === 0) return;
    const email = form.email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
    const t = setTimeout(() => {
      fetch('/api/abandoned-cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, items, subtotal: totalFor(items) }),
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [step, form.email, items, totalFor]);

  // Live shipping rates (Shippo / ClickShip): once there's enough of an
  // address to quote, fetch real carrier rates (debounced). If nothing comes
  // back — no API keys set yet, a provider error, or a slow response — this
  // silently stays empty and the flat $12 rate below keeps being used, so
  // checkout is never blocked on it.
  // 🔴 Only the NEWEST quote may write state. ClickShip is accepted and then
  // polled — its own budget is ~14s and the route's backstop is 17s — so two
  // requests are routinely in flight at once while someone finishes typing an
  // address, and they can complete out of order. A slow earlier request landing
  // last used to overwrite good rates with "we couldn't get live carrier
  // rates", and its `setRatesLoading(false)` cleared the spinner while the
  // newer request was still running, so the warning appeared underneath. That
  // is the second half of the reported flashing. A counter rather than an
  // AbortController on purpose: aborting would cancel the request at the edge
  // and lose a quote that is very likely to be the one we want a second later.
  const rateReq = useRef(0);
  // 🔴 Bumped by the notice's "Try again" button, and a dependency of the
  // effect below so a retry goes through the SAME request path as a keystroke.
  // A second, separate fetch would be a second place for the race guard to be
  // got wrong, on the one screen where a wrong answer costs an order.
  const [retryNonce, setRetryNonce] = useState(0);
  /**
   * Is this address one a carrier can be asked about, and with what values?
   *
   * 🔴 ONE expression, used by the quoting effect AND by the Place-order gate
   * below. They have to agree exactly: the gate holds the button until a quote
   * lands, so a gate that thinks an address is quotable when the effect does
   * not would hold it **for ever** on an address nobody is asking about. Two
   * copies of this condition is the shape that produces that, which is why it
   * is derived once rather than written twice.
   *
   * The trimmed values travel with it for the reason the effect already
   * records: gating on one value and posting another makes the guard look
   * enforced while it is not.
   */
  const quoteAddress = useMemo(() => {
    const postal = form.postal.trim();
    const street = form.address.trim();
    const city = form.city.trim();
    const province = form.province;
    const ok = isCanadianPostal(postal) && !!province && !!street && !!city
      && !provinceMismatch(province, postal);
    return { postal, street, city, province, ok };
  }, [form.postal, form.address, form.city, form.province]);

  useEffect(() => {
    if (step !== 'checkout' || items.length === 0) { rateReq.current++; setLiveRates([]); setQuoteToken(''); setSelectedRateKey(''); setRatesUnavailable(false); setRatesLoading(false); return; }
    // Trimmed once, in `quoteAddress` above, because the gate on the Place
    // order button reads the same values.
    const { postal, street, city, province } = quoteAddress;
    // Was `postal.length < 6`, which "L2H 2M" passes while still being half
    // typed — so every keystroke past the sixth character fired a real Shippo
    // request that both carriers rejected, and each one logged a
    // `shipping.shippo.norates` row as though Shippo were misconfigured.
    //
    // ⚠️ The street and the city are required here for the same reason, and
    // their absence is the other way this panel cried wolf: a carrier rejects an
    // address with no street line, so the quote came back empty and the screen
    // blamed the postal code — "double-check the postal code and province" —
    // while the real answer was that the customer had not finished typing.
    // Autofill lands postal and province before the street often enough that
    // this was reachable on a first visit.
    // ⚠️ A province that contradicts its own postal code is not quotable, and
    // asking anyway is worse than not asking. UPS refuses it outright ("Hard:
    // The postal code T5G2L7 is invalid for BC Canada" — Edmonton, quoted as
    // BC), so Shippo returns nothing and the panel blames the address the
    // customer got right; Canada Post does not refuse, so the customer is shown
    // a rate priced for the wrong province. The form pre-selects BC and
    // `calcTax` charges from it, which is why this pairing is common enough to
    // have filled `error_log` on its own.
    //
    // The order route refuses the same pairing outright (see postal.ts). This
    // is the cheaper half of the same rule: don't spend a carrier request on an
    // address that cannot be shipped to as described.
    if (!quoteAddress.ok) {
      rateReq.current++;
      setLiveRates([]); setQuoteToken(''); setSelectedRateKey(''); setRatesUnavailable(false); setRatesLoading(false);
      return;
    }
    const t = setTimeout(async () => {
      const seq = ++rateReq.current;
      setRatesLoading(true);
      try {
        const res = await fetch('/api/shipping-rates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items,
            address: { street, unit: form.unit, city, province, postal, country: 'CA' },
          }),
        });
        const d = await res.json();
        if (seq !== rateReq.current) return;
        const rates: LiveRate[] = d.rates || [];
        setLiveRates(rates);
        setQuoteToken(typeof d.quoteToken === 'string' ? d.quoteToken : '');
        setSelectedRateKey(rates[0] ? `${rates[0].provider}:${rates[0].id}` : '');
        setRatesUnavailable(rates.length === 0);
      } catch {
        if (seq !== rateReq.current) return;
        setLiveRates([]); setQuoteToken(''); setSelectedRateKey(''); setRatesUnavailable(true);
      }
      if (seq === rateReq.current) setRatesLoading(false);
    }, 900);
    return () => clearTimeout(t);
  }, [step, items, quoteAddress, form.unit, retryNonce]);

  // ⚠️ Generic per key, NOT `v: string | boolean`. Widening the union would
  // let a boolean be written into a text field and a string into `subscribe`,
  // silently — the opposite of what adding a non-string field should cost.
  // `OrderForm[K]` is strictly tighter than the old `v: string`, which also
  // accepted any string for `paymentMethod`.
  const setF = <K extends keyof OrderForm>(k: K, v: OrderForm[K]) => {
    setForm(p => ({ ...p, [k]: v }));
    if (errors[k]) setErrors(p => ({ ...p, [k]: undefined }));
  };

  const applyAddress = (id: string) => {
    setSelectedSavedId(id);
    if (!id) return;
    const addr = savedAddresses.find(a => a.id === id);
    if (!addr) return;
    setForm(p => ({
      ...p,
      name: addr.name || p.name,
      street: addr.street,
      address: addr.street,
      city: addr.city,
      province: addr.province || 'BC',
      postal: addr.postal,
      // Only overwrite from the saved address when it actually has one — older
      // saved addresses predate these fields, and blanking something the
      // customer just typed would be worse than leaving it.
      ...(addr.phone ? { phone: addr.phone } : {}),
      ...(addr.unit ? { unit: addr.unit } : {}),
    }));
    setErrors({});
  };

  // Over `items`, not the store's cart: in express mode the cart may hold other
  // products that are explicitly NOT being bought right now.
  const subtotal = totalFor(items);
  const selectedRate = liveRates.find(r => `${r.provider}:${r.id}` === selectedRateKey);
  // Live carrier rate when one's been quoted and picked; otherwise the flat
  // fallback rate (which is every order while Shippo/ClickShip aren't
  // configured, or before an address is entered).
  //
  // There is no free-shipping threshold — removed 2026-08-29 at the owner's
  // instruction. priceOrder decides the real figure server-side; this is the
  // preview and has to agree with it, or the total moves at the last step.
  const shipping = selectedRate ? selectedRate.amount : (subtotal > 0 ? FLAT_RATE_FALLBACK : 0);
  /**
   * 🔴 A quote is on its way and the summary is showing the flat rate in the
   * meantime — so the customer must not be able to COMMIT to it yet.
   *
   * This is the FOURTH cause of a $25 order, and the only one of the four that
   * leaves nothing in `error_log`. `validateShipping` returns at its very first
   * line when the claim already equals `FLAT_RATE_FALLBACK` — correctly, since
   * re-quoting a customer who was shown $25 could only bait-and-switch them —
   * so every instrumented path added for the other three is skipped and the
   * order looks, from the database, exactly like an address no carrier serves.
   *
   * The window is wider than it looks: the effect debounces **900ms** before it
   * even starts, and `ratesLoading` is set inside that timeout, so for the first
   * 900ms there is no spinner, no notice and no selected rate — just $25 in the
   * summary and an enabled button. ClickShip then polls for up to ~12s. On a
   * phone, which is ~99% of traffic, filling the last field and pressing the
   * red button inside that window is the ordinary thing to do, not an edge case.
   *
   * ⚠️ It is derived from `quoteAddress.ok`, the SAME expression the effect
   * gates on, and it lifts the moment either outcome lands — a rate is selected
   * (the effect auto-selects `rates[0]`) or `ratesUnavailable` is set, which
   * every path including the catch does. An address nobody can quote is never
   * held, so checkout cannot be blocked by this: `FLAT_RATE_FALLBACK` stays the
   * designed floor, and what changes is only that the customer stops paying it
   * while the real answer is still in flight.
   */
  const quotePending = step === 'checkout' && subtotal > 0
    && quoteAddress.ok && !selectedRate && !ratesUnavailable;
  const discount = promoApplied?.savings ?? 0;

  // ── GA4 ecommerce funnel (see gaEcommerce.ts) ────────────────────────────
  // 🔴 No `purchase` is fired from this page for ANY method: nothing is charged
  // when an order is placed here — card goes out to Square, e-Transfer and
  // crypto are sent by hand — so the sale is counted server-side when the order
  // is marked PAID (gaPurchase.ts). Each event below fires once per moment,
  // guarded by a ref, so a re-render cannot repeat it.
  const gaSent = useRef({ viewCart: false, begin: false, shipping: false });
  useEffect(() => {
    if (step !== 'cart' || gaSent.current.viewCart || !items.length || etransferOrder) return;
    gaSent.current.viewCart = true;
    ecommerce.viewCart(items, catalog);
  }, [step, items, catalog, etransferOrder]);
  useEffect(() => {
    // Every arrival at the checkout step is a checkout begun; going Back and
    // returning is a second attempt, and counts as one.
    if (step !== 'checkout') { gaSent.current.begin = false; gaSent.current.shipping = false; return; }
    if (gaSent.current.begin || !items.length) return;
    gaSent.current.begin = true;
    ecommerce.beginCheckout(items, catalog, promoApplied?.code);
  }, [step, items, catalog, promoApplied]);
  useEffect(() => {
    // Shipping is "entered" when the quote settles on an answer: a carrier
    // rate the customer can see, or the flat rate for an unquotable address.
    if (step !== 'checkout' || gaSent.current.shipping || !items.length) return;
    const tier = selectedRate ? `${selectedRate.carrier} · ${selectedRate.service}` : ratesUnavailable ? 'Flat rate' : '';
    if (!tier) return;
    gaSent.current.shipping = true;
    ecommerce.addShippingInfo(items, catalog, tier);
  }, [step, items, catalog, selectedRate, ratesUnavailable]);
  /** A quantity change, counted as an add or a remove of the difference. */
  const changeQty = (id: string, next: number, pack: number | undefined, prev: number) => {
    setQty(id, next, pack);
    const p = catalog.find(x => x.id === id);
    if (!p || next === prev) return;
    if (next > prev) ecommerce.addToCart(p, pack ?? 1, next - prev);
    else ecommerce.removeFromCart(p, pack, prev - Math.max(0, next));
  };
  const removeLine = (id: string, pack: number | undefined, qty: number) => {
    removeItem(id, pack);
    const p = catalog.find(x => x.id === id);
    if (p) ecommerce.removeFromCart(p, pack, qty);
  };
  // Loyalty redemption: cap the points the shopper asked to use to their real
  // balance and to the redeemable share of the subtotal (maxRedeemPct) after the
  // promo discount. The server re-quotes this authoritatively — this is just for
  // an accurate preview.
  const redeemableSubtotal = Math.max(0, subtotal - discount) * (loyalty.maxRedeemPct / 100);
  const maxRedeemablePoints = loyalty.enabled
    ? Math.min(loyalty.balance, Math.floor(redeemableSubtotal / loyalty.redeemRate))
    : 0;
  const effectivePoints = Math.max(0, Math.min(pointsApplied, maxRedeemablePoints));
  const pointsDiscount = loyalty.enabled ? Math.round(effectivePoints * loyalty.redeemRate * 100) / 100 : 0;
  // Points this order will earn once paid (1 pt/$1 net product spend, before any
  // VIP multiplier — shown to signed-in shoppers as encouragement).
  const pointsToEarn = loyalty.enabled && loyalty.signedIn
    ? Math.max(0, Math.floor((subtotal - discount - pointsDiscount) * loyalty.earnRate))
    : 0;
  // Prices shown site-wide are tax-exclusive; tax is only calculated and
  // added once the customer is on the checkout step (province is known).
  const taxInfo = calcTax(Math.max(0, subtotal - discount - pointsDiscount) + shipping, form.province);
  const tax = step === 'checkout' ? taxInfo.amount : 0;
  // Shipping isn't known until there's an address to quote against, so the cart
  // step must not fold the flat-rate guess into the total. It used to: the cart
  // showed "Shipping (Canada) $12.00" and a total built on it, then checkout
  // re-quoted the real carrier rate and the total jumped ($15.50 → $25.26 on a
  // one-tablet order). Quoting a total you then increase is the version of this
  // that costs trust, which is why tax was already withheld here.
  const shippingCharged = step === 'checkout' ? shipping : 0;
  const total = subtotal + shippingCharged - discount - pointsDiscount + tax;
  // Everything that decides what was ordered and how it is to be paid. The
  // ADDRESS is deliberately in it: a corrected street or postcode changes the
  // shipping quote and the tax, so reusing the old order would charge the old
  // figures for the new address.
  const checkoutSig = [
    total.toFixed(2),
    form.paymentMethod,
    form.email.trim().toLowerCase(),
    form.name.trim(),
    form.address.trim(),
    form.unit.trim(),
    form.city.trim(),
    form.province,
    form.postal.trim().toUpperCase(),
    form.phone.trim(),
  ].join('|');

  // 🔴 Cleared the moment any of that changes, and not only checked inside
  // handleCheckout — the "pay another way" button reads the hold too, and
  // left stale it would hand the customer the OLD total while clearing a
  // basket they have since added to.
  useEffect(() => {
    if (placedRef.current && placedRef.current.sig !== checkoutSig) holdOrder(null);
  }, [checkoutSig]);

  const [pointsError, setPointsError] = useState('');
  const applyPoints = () => {
    const n = Math.floor(Number(pointsInput) || 0);
    if (n > 0 && loyalty.minRedeem > 0 && n < loyalty.minRedeem) {
      setPointsError(`Redeem at least ${loyalty.minRedeem} points.`);
      return;
    }
    setPointsError('');
    setPointsApplied(n > 0 ? n : 0);
  };

  const applyPromo = async () => {
    if (!promoCode.trim()) return;
    setPromoLoading(true); setPromoError('');
    try {
      const { data: { session: ps } } = await supabase.auth.getSession();
      const res = await fetch('/api/discount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // `items` so a product-scoped code can be checked against what is
        // actually in the cart. Ids and quantities only — the route prices them
        // from the catalogue.
        body: JSON.stringify({
          code: promoCode,
          subtotal,
          token: ps?.access_token,
          items: items.map(i => ({ id: i.id, qty: i.qty, pack: i.pack ?? 1 })),
        }),
      });
      if (!res.ok) { setPromoError("That didn't go through. Please try again."); return; }
      const data = await res.json();
      if (data.valid) { setPromoApplied(data); setPromoCode(''); }
      else { setPromoError(data.error || "That code doesn't look right."); }
    } catch {
      setPromoError("Couldn't reach us. Please check your connection.");
    } finally {
      setPromoLoading(false);
    }
  };

  // 🔴 The saving is RE-QUOTED whenever the basket changes. It used to be
  // frozen at the moment the code was applied, so removing an item afterwards
  // left the old (larger) saving on screen while the server priced the order
  // on what was actually in it — the cart then showed less tax and a lower
  // total than the customer was charged (`order.total_mismatch`, "the cart
  // displayed a tax the server did not charge"). The server stays
  // authoritative; this only keeps the preview honest.
  const promoCodeApplied = promoApplied?.code;
  const basketKey = items.map(i => `${i.id}:${i.qty}:${i.pack ?? 1}`).join('|') + `@${subtotal}`;
  const promoKeyRef = useRef(basketKey);
  useEffect(() => {
    if (!promoCodeApplied) { promoKeyRef.current = basketKey; return; }
    if (promoKeyRef.current === basketKey) return;
    promoKeyRef.current = basketKey;
    let stale = false;
    (async () => {
      try {
        const { data: { session: ps } } = await supabase.auth.getSession();
        const res = await fetch('/api/discount', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: promoCodeApplied,
            subtotal,
            token: ps?.access_token,
            items: items.map(i => ({ id: i.id, qty: i.qty, pack: i.pack ?? 1 })),
          }),
        });
        if (stale || !res.ok) return;
        const data = await res.json();
        if (stale) return;
        if (data.valid) setPromoApplied(data);
        else {
          setPromoApplied(null);
          setPromoError(data.error || 'That code no longer applies to this cart.');
        }
      } catch { /* keep the last quote; checkout re-prices anyway */ }
    })();
    return () => { stale = true; };
  }, [basketKey, promoCodeApplied, subtotal, items]);

  const cartProducts = items.map(item => {
    const p = catalog.find(x => x.id === item.id);
    return { ...item, product: p };
  }).filter(x => x.product);

  // 🔴 No `unavailableItems` derivation any more, and that is the fix rather
  // than a tidy-up. The cart used to NOTICE a retired product and keep it:
  // `cartProducts` filtered it out of the rows, `packPrice` had nothing to
  // price it with, and the result was a cart showing a warning, no line items,
  // a $0.00 subtotal — and an enabled "Continue to checkout". The lines are
  // dropped by the store the moment a live catalogue lands (`setCatalog`), so
  // here there is only the removal to explain.

  const validate = () => {
    const e: Partial<Record<keyof OrderForm, string>> = {};
    if (!form.name.trim()) e.name = 'Please enter your name';
    if (!form.email.trim()) e.email = 'Please enter your email';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = "That email doesn't look right";
    // Required, because the carrier needs someone to call when a delivery goes
    // wrong — see src/lib/phone.ts.
    if (!form.phone.trim()) e.phone = 'Please enter a phone number for the courier';
    else if (!isValidPhone(form.phone)) e.phone = "That phone number doesn't look right";
    if (!form.address.trim()) e.address = 'Please enter your street address';
    if (!form.city.trim()) e.city = 'Please enter your city';
    // 🔴 Empty and INCOMPLETE are two different messages, and the second one is
    // the one that matters. Client, 2026-09-10: autofill routinely fills only
    // the first three characters ("V9T"), and Wix took the order anyway. To the
    // customer that field looks filled in, so "Please enter your postal code"
    // reads as the page failing to see what is plainly in the box — they retype
    // the same three characters and press the button again.
    // The server refuses this too (api/orders); this is so they find out before
    // pressing Place order rather than after.
    if (!form.postal.trim()) e.postal = 'Please enter your postal code';
    else if (!isCanadianPostal(form.postal)) e.postal = 'Please enter the full postal code, like V9R 1A1';
    // 🔴 The province sets the TAX RATE and this form pre-selects BC, so an
    // Alberta customer who never opens the dropdown is billed 12% instead of
    // 5%. Reported on the PROVINCE, not the postal code: the postal code is
    // the part they typed and the province is the part they left alone, and
    // blaming the field they got right is the mistake the "empty vs
    // incomplete" postal messages already exist to avoid.
    else {
      const should = provinceMismatch(form.province, form.postal);
      if (should) e.province = `${form.postal.trim().toUpperCase()} is in ${should}. Please pick the province that matches — it sets the tax you pay.`;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleCheckout = async () => {
    setFormError('');
    // Defensive: the button is disabled while this is true, but a stray Enter
    // key or a second click landing on the same tick must not slip an order
    // through at the flat rate while its real quote is still in flight.
    if (quotePending) {
      setFormError('One moment — we are getting the shipping price for this address.');
      return;
    }
    if (etAckMissing) {
      setFormError(ETRANSFER_MEMO_ACK_ERROR);
      return;
    }
    if (!validate()) {
      // The invalid fields are above, and on a phone the button is often the
      // only thing on screen — without this, pressing it appears to do nothing.
      setFormError('Please check the highlighted fields above.');
      return;
    }
    const attribution = getAttribution();
    funnel.beginCheckout(items.length, total, form.paymentMethod, attribution.source);
    // GA4: the payment method is committed when the order is placed.
    ecommerce.addPaymentInfo(items, catalog, form.paymentMethod, promoApplied?.code);
    setSubmitting(true);
    try {
      const { data: { session: coSession } } = await supabase.auth.getSession();
      const token = coSession?.access_token;

      // 🔴 A card that was refused left a real, placed order behind. Retrying
      // reuses it rather than placing a second one for the same basket —
      // without this, every attempt at a mistyped expiry date is another order
      // in /admin that somebody has to work out is a duplicate.
      const held = placedRef.current && placedRef.current.sig === checkoutSig ? placedRef.current : null;
      if (!held) holdOrder(null);

      // Every method places the order first, then pays — card via the Square
      // link, e-Transfer / crypto per their on-screen instructions.
      const res = held ? null : await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          address: { street: form.address, unit: form.unit, city: form.city, province: form.province, postal: form.postal, phone: normalizePhone(form.phone) },
          notes: form.notes.trim(),
          // 🔴 A real boolean, never `form.subscribe ? 'yes' : 'no'` or a
          // truthy string. The schema takes a boolean and the route honours
          // only an explicit `true`, so an unticked box cannot subscribe
          // anyone — which is the half of CASL that software can enforce.
          subscribe: form.subscribe === true,
          items,
          subtotal,
          shipping,
          // Which service they picked, so the admin panel knows what was sold
          // instead of guessing at ship time. It cannot buy a price: with a
          // signed quote it has to name a service that token actually offered,
          // and without one the server re-quotes and this only tells two
          // equally-priced services apart.
          shipping_method: selectedRate ? `${selectedRate.carrier} · ${selectedRate.service}` : undefined,
          // 🔴 The signed quote these rates came with. It is what lets the
          // server honour the price on this screen without asking the carriers
          // again — the second question is where three of the four silent
          // flat-$25 bugs lived. Sent only when a rate was actually picked: a
          // token beside the flat rate would describe a choice nobody made.
          quote_token: selectedRate ? quoteToken || undefined : undefined,
          tax,
          total,
          attribution,
          discount_code: promoApplied?.code,
          discount_amount: discount,
          points_redeem: effectivePoints,
          // Not sent while the program is off. The server ignores it either way,
          // but a ?ref= link still prefills the (now hidden) state — so without
          // this the order would carry a code the customer never saw, and
          // switching loyalty back on before that order is paid would pay out on
          // an invisible input.
          referral_code: (programOn && referralCode.trim()) || undefined,
          payment_method: form.paymentMethod,
          // 🔴 Tells the confirmation email NOT to carry a "Pay by card"
          // button, because this browser is about to charge the card itself.
          // Gated on `cardReady` — the form having actually mounted — which is
          // the one thing only the client knows. Any other state falls through
          // to the pay-by-link panel, and that customer still needs the link.
          card_on_page: form.paymentMethod === 'card' && cardReady,
          token,
        }),
      });
      const data = held
        ? { order: { order_number: held.orderNumber } }
        : await res!.json();
      if (data.order) {
        // Conversion event. Every method places the order here and pays after,
        // so this — not a processor redirect — is the point the funnel converts.
        // It previously fired only on the Stripe success page, so it stopped
        // firing at all when Stripe went and the funnel lost its final step.
        // ⚠️ Once per ORDER, not once per attempt. A retry after a declined
        // card reuses the order above, and firing these again would count one
        // purchase twice in the funnel.
        if (!held) {
          funnel.purchase(data.order.order_number, total);
          // The checkout box joined the list server-side with the order; count
          // it here, where it is known to have succeeded (the order exists),
          // and remember it on this device so the popup and the post-order
          // invite do not ask again.
          if (form.subscribe === true) { markSubscribed(); signups.newsletter('checkout'); }
          try { localStorage.removeItem('7oh_ref'); } catch {}
        }
        const order: EtransferOrder = { orderNumber: data.order.order_number, total, email: form.email, method: form.paymentMethod, subscribed: form.subscribe === true };

        // 🔴 THE CARD IS CHARGED AFTER THE ORDER EXISTS, never before.
        // A charge with no order behind it is money taken that nothing can
        // ship and nothing can refund automatically; an order with no charge
        // is just an unpaid order the customer can still pay by link. So the
        // order is placed first and this is the second step.
        //
        // ⚠️ EVERY failure here leaves `order.paid` false and falls through to
        // the existing pay-by-link panel. A card that declines, a token that
        // will not mint, Square unreachable — the customer still has a real
        // order and a way to pay for it. Nothing in this block may throw.
        // 🔴 EVERY exit from this block must leave `payError` set, or the card
        // is silently skipped and the customer reads "Order confirmed ·
        // Complete your payment below" as though that were the plan. Two of
        // these reached a real test (ORD-MWZB1K99) and produced no row
        // anywhere, server-side or client-side: the gate used to be
        // `card && cardReady`, so a form that never became ready was simply
        // not a case the code had.
        // Set by the paths a customer can act on, and read after the block.
        let retryableCard = false;
        if (form.paymentMethod === 'card' && cardStatus === 'unavailable') {
          // Square is not offered on this host at all. Behave exactly as the
          // checkout did before any of this existed: the order is placed and
          // the existing pay-by-link panel takes it from here. Saying anything
          // about a card form would be describing something that was never on
          // the page.
        } else if (form.paymentMethod === 'card' && !cardReady) {
          // ⚠️ `loading` is retryable and `failed` is not: waiting a moment
          // fixes the first, and nothing the customer does fixes the second —
          // holding them on a form that will never mount is worse than a
          // pay-by-link panel that works.
          retryableCard = cardStatus === 'loading';
          order.payError = retryableCard
            ? 'The card form is still loading. Give it a moment and try again.'
            : 'The card form did not load, so your card has not been charged.';
          void reportCardSkip('form-not-ready', order.orderNumber);
        } else if (form.paymentMethod === 'card') {
          try {
            // 🔴 The verification details go IN, or `verifyBuyer` is never
            // called and the liability shift silently never happens. The
            // component reports a missing argument rather than shrugging,
            // because a verification step that stopped running looks exactly
            // like one that is working until somebody has a chargeback.
            const tok = await cardRef.current?.tokenize({
              amount: verifyAmount(total),
              currencyCode: 'CAD',
              billingContact: billingContactFor(form),
            });
            const cardToken = tok?.token;
            // ⚠️ Reported, never shown and never blocking. A card that could
            // not be verified is still charged — see runVerify — so this row
            // is the only trace that the protection did not apply.
            if (tok?.verifyError) {
              void reportCardSkip(`verify: ${tok.verifyError}`, order.orderNumber);
            }
            if (!cardToken) {
              // 🔴 Square's OWN reason, which names the field it rejected.
              // The form shows it on the checkout screen — the screen being
              // replaced right now — so it has to be repeated here or the
              // customer is told only that something was unreadable, which
              // names nothing they can fix. It is reported for the same
              // reason: without it the row says "no-token" and no more.
              const why = tok?.error || 'Your card details could not be read.';
              // Square named the field. Staying is what makes that useful:
              // the field is still on screen to be corrected.
              retryableCard = true;
              order.payError = `${why} Your card has not been charged.`;
              void reportCardSkip(`no-token: ${why}`, order.orderNumber);
            }
            if (cardToken) {
              const payRes = await fetch('/api/square/pay', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  orderNumber: order.orderNumber,
                  sourceId: cardToken,
                  // 🔴 Minted HERE, once, and reused if this exact request is
                  // retried. Generated inside the route it would be fresh on
                  // every attempt, which is the double-charge safeguard gone.
                  idempotencyKey: crypto.randomUUID(),
                  // ⚠️ `undefined` when Square judged no challenge was needed,
                  // which is the ordinary case — `JSON.stringify` drops the
                  // key entirely and the schema treats it as optional. Sending
                  // `null` instead would fail validation and 400 the majority
                  // of honest card payments.
                  verificationToken: tok?.verificationToken || undefined,
                }),
              });
              const payData = await payRes.json().catch(() => ({}));
              if (payRes.ok && payData?.ok) {
                order.paid = true;
              } else {
                // 🔴 On the ORDER, not in `formError`. This screen is about to
                // be replaced by the confirmation one, which never renders
                // that state — so a decline written there is set and never
                // seen. Carried here it survives the swap and the reload.
                //
                // ⚠️ The fallback is NOT optional. A response that is neither
                // ok nor carrying `error` — a 500 page, an HTML error from the
                // edge, a body that failed to parse — would otherwise be the
                // one shape that still says nothing at all.
                // 🔴 The ROUTE decides, via `isCustomerFixable` — a declined
                // card, a wrong CVV, insufficient funds. Deciding again here
                // would be a second copy of that list, free to disagree with
                // the one the server actually applies.
                retryableCard = payData?.declined === true;
                order.payError = String(payData?.error || 'Your card could not be charged.');
                if (!payData?.error) void reportCardSkip(`bad-response-${payRes.status}`, order.orderNumber);
              }
            }
          } catch {
            // Network or parse. The order stands and the link still works —
            // but the customer typed a card, so they are told it was not used.
            order.payError = 'We could not reach the card processor, so your card has not been charged.';
            void reportCardSkip('threw', order.orderNumber);
          }
        }
        // 🔴 A CARD THE CUSTOMER CAN FIX KEEPS THEM ON CHECKOUT.
        //
        // Carrying a declined card to the confirmation screen reads as the
        // purchase having gone through, and it puts the card form — the one
        // thing that could correct a mistyped expiry date — on the screen
        // they have just left. So a refusal they can act on stays put: the
        // reason is shown beside the button they pressed, the fields are
        // still there, and Place order tries again against the SAME order.
        //
        // ⚠️ Only a fixable refusal. `declined` is the route's own
        // `isCustomerFixable` — a wrong CVV, an expired card, insufficient
        // funds. Square being unreachable or misconfigured is not something
        // retrying the card mends, so those fall through and the customer
        // gets a real order with a pay-by-link panel instead of a loop.
        if (retryableCard) {
          holdOrder({ orderNumber: order.orderNumber, total, sig: checkoutSig });
          setFormError(order.payError || 'Your card was declined.');
          return;
        }

        // From here the customer leaves checkout, so the basket goes.
        // ⚠️ Express purchases clear only their own line — clearCart() would
        // delete a basket they built and did not just pay for.
        holdOrder(null);
        if (expressMode) clearBuyNow(); else clearCart();

        // Persist so the payment instructions survive leaving/returning.
        try {
          localStorage.setItem('7oh_last_order', JSON.stringify(order));
          window.history.replaceState(null, '', `/cart?order=${encodeURIComponent(order.orderNumber)}`);
        } catch {}
        setEtransferOrder(order);
      } else {
        setFormError(data.error || 'Something went wrong. Please try again.');
      }
    } catch {
      setFormError("Couldn't reach us. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // Order-placed screen: show the payment instructions for the method the
  // customer chose. All three appear only in the ?preview=pay demo, or for a
  // legacy order that has no stored method.
  if (etransferOrder) {
    const isPreview = etransferOrder.orderNumber === 'ORD-PREVIEW';
    const showAll = isPreview || !etransferOrder.method;
    // 🔴 A PAID ORDER IS NEVER SHOWN A WAY TO PAY. `paid` is set only when
    // Square answered COMPLETED for this order, so an e-Transfer order, a
    // crypto order, a declined card and every order placed before Square went
    // native all still get their instructions exactly as before.
    const alreadyPaid = etransferOrder.paid === true;
    const showCard = !alreadyPaid && (showAll || etransferOrder.method === 'card');
    const showEtransfer = !alreadyPaid && (showAll || etransferOrder.method === 'etransfer');
    const showCrypto = !alreadyPaid && (showAll || etransferOrder.method === 'crypto');
    return (
      <div className="rise">
        <div className="wrap" style={{ padding: '64px 32px', maxWidth: 640 }}>
          <div style={{ textAlign: 'center', marginBottom: 40 }}>
            <div style={{ width: 68, height: 68, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 22px', border: '2px solid var(--forest)' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5"/>
              </svg>
            </div>
            {/*
              🔴 "Order confirmed" over a declined card is a contradiction the
              customer has to resolve themselves, and the obvious resolution —
              that the payment went through — is the wrong one. The order IS
              placed (it has to be: the charge needs something to reference),
              but what the screen leads with has to be the thing that did not
              happen.
            */}
            <h1 className="display" style={{ fontSize: 32, marginBottom: 10 }}>{
              alreadyPaid ? 'Payment received'
                : etransferOrder.payError ? 'Payment needed'
                : showAll ? 'Order confirmed. Choose how to pay'
                : 'Order confirmed'
            }</h1>
            <p style={{ fontSize: 15, color: 'var(--ink-3)' }}>
              {etransferOrder.orderNumber} · Confirmation sent to {etransferOrder.email}
            </p>
            {alreadyPaid ? (
              <p style={{ fontSize: 14, color: 'var(--ink-3)', marginTop: 6 }}>
                Your card has been charged and your order is confirmed. Nothing further is needed — we&rsquo;ll email tracking as soon as it ships.
              </p>
            ) : etransferOrder.payError ? (
              // Deliberately NOT a second copy of the reason — that is in the
              // panel below, and saying it twice 100px apart is the trap the
              // Ship modal already recorded.
              <p style={{ fontSize: 14, color: 'var(--ink-3)', marginTop: 6 }}>
                Your order is saved. It ships once payment reaches us.
              </p>
            ) : !showAll && (
              <p style={{ fontSize: 14, color: 'var(--ink-3)', marginTop: 6 }}>Complete your payment below to finish.</p>
            )}
          </div>

          {/*
            🔴 The card was tried and refused. Without this the screen reads
            "Order confirmed · Complete your payment below" with nothing saying
            why the card they just typed did not work — which reads as the card
            form being broken, not as their bank declining.

            ⚠️ It says the order is SAFE in the same breath. "Declined" on its
            own invites them to start again, and a second order is worse than
            an unpaid one.
          */}
          {!alreadyPaid && etransferOrder.payError && (
            <div
              role="alert"
              style={{
                background: 'var(--forest-tint)',
                border: '1px solid var(--forest)',
                borderRadius: 12,
                padding: '14px 16px',
                marginBottom: 16,
              }}
            >
              <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--forest-text)' }}>
                {etransferOrder.payError}
              </p>
              <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--ink-3)' }}>
                Your order is saved and nothing has been charged. Pay with one of the options below
                to finish it — there is no need to order again.
              </p>
            </div>
          )}

          {/* Pay by card (branded redirect hides the processor origin) */}
          {showCard && (
          <div className="card" style={{ padding: 24, marginBottom: 16, border: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <span className="mono" style={{ fontSize: 11, letterSpacing: '.08em', color: 'var(--forest)', textTransform: 'uppercase', fontWeight: 700 }}>{showAll ? 'Option 1 · Fastest' : 'Card payment'}</span>
            </div>
            <h2 style={{ fontSize: 18, marginBottom: 6 }}>Pay by credit card</h2>
            {/* 🔴 The vendor name is named BEFORE they leave (client,
                2026-09-09). The amber note below has always said it, but that
                one is about the card statement days later — this is about the
                page they are about to land on, and an unfamiliar company name
                on a payment screen is a moment of doubt that loses the sale
                right there. Two different moments, so it is worth saying twice.
                Highlighted with an explicit `--ink` because the paragraph is
                `--ink-3`: a <strong> alone would only be bold grey, which is
                not what "highlight" buys. */}
            <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.55, marginBottom: 12 }}>
              You&apos;ll be taken to a secure payment page, with the vendor labelled{' '}
              <strong style={{ color: 'var(--ink)' }}>Ember Peaks Inc.</strong> Enter the amount shown below, then complete your payment. Your order will be packaged and you&apos;ll receive a tracking number soon.
            </p>
            {/* 🔴 The AMOUNT IS THE ONLY FIELD, and the order number is
                deliberately not asked for (client, 2026-09-09: "for credit card
                checkout we can remove the order #. There's no place to put the
                order number on the credit card site").
                This block used to show a "Note / memo" field pre-filled with the
                order number and a paragraph insisting it be pasted there —
                written on the assumption that Square's hosted link has a note
                field. It does not. So the instruction asked the customer to do
                something the payment page gives them no way to do, which reads
                as the store's own screen being wrong.
                Nothing is lost by removing it: an instruction that cannot be
                followed was never carrying the reference anyway. Reconciliation
                is by the cardholder name against the order name, which the
                client reports has matched every time so far, plus the summed
                "Pending payment" figure on /admin → Overview. If a total ever
                cannot be matched, e-Transfer and crypto still carry the order
                number and those paths are unchanged. */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              <CopyField label="Amount" value={`$${etransferOrder.total.toFixed(2)} CAD`} />
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5, marginBottom: 16, padding: '11px 13px', background: 'var(--warn-bg)', border: '1px solid var(--warn)', borderRadius: 'var(--r-sm)' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--warn)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }}>
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              {/* Narrowed to the STATEMENT once the paragraph above took over
                  naming the payment page. It used to carry both, and leaving it
                  whole would have read as the same sentence twice — the trap the
                  Ship modal notes in CLAUDE.md. This half is the one that
                  matters days later: an unrecognised line on a statement is how
                  a real payment turns into a chargeback. */}
              <span>The same name appears on your <strong>card statement</strong>, not 7OHYEA.</span>
            </div>
            <PayByCardButton amount={etransferOrder.total} />
          </div>
          )}

          {showEtransfer && (
          <div className="card" style={{ padding: 28, background: 'var(--forest)', color: '#fff', border: 'none', marginBottom: 20 }}>
            <span className="mono" style={{ fontSize: 11, letterSpacing: '.08em', color: 'rgba(255,255,255,.7)', textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: 10 }}>{showAll ? 'Option 2 · No fees' : 'Interac e-Transfer'}</span>
            <h2 style={{ fontSize: 18, marginBottom: 16, color: '#fff' }}>Pay by Interac e-Transfer</h2>
            <div style={{ marginBottom: 16 }}>{renderEtMemoBox(true, false)}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* 🔴 The badge is the only thing on any screen telling a repeat
                  customer the address moved — they tap a saved payee rather
                  than reading a field they have used before, and the money
                  then lands in an account the store has moved off with nothing
                  anywhere reporting it. See `etransferNotice.ts`. */}
              <CopyField
                label="Send to"
                value={SITE.etransferEmail}
                tone="dark"
                badge={ETRANSFER_ADDRESS_IS_NEW ? ETRANSFER_NEW_LABEL : undefined}
              />
              <CopyField label="Amount" value={`$${etransferOrder.total.toFixed(2)} CAD`} tone="dark" />
              <CopyField label="Message / reference" value={etransferOrder.orderNumber} tone="dark" mono />
              {/* 🔴 SHOWN IN BOTH MODES, deliberately. Interac requires a
                  security question whenever the recipient is not on
                  autodeposit; if we do not give the sender one they invent
                  their own, nobody here can answer it, and the transfer
                  expires back to them ~30 days later — with no error, no row
                  and no screen on our side saying so.
                  These used to be gated on `!etPay.autodeposit`, so one
                  toggle — a claim about somebody else's bank, made from a
                  chat message — stripped the password off every screen at
                  once. A password nobody is asked for costs nothing; a
                  missing one costs the order. See `etransferPayment.ts`.
                  Badged because this is the change Kyle asked to be
                  unmissable: *"make sure it's very visible so people can't
                  miss the change"*, *"there needs to be a 'NEW' part added"*.
                  ⚠️ Gated on `payReady` as well as the switch: these are the
                  two values the customer retypes into their bank, so they must
                  not appear and then CHANGE when the settings land. Late is
                  free; rewriting itself under a customer who has already
                  copied one is not. */}
              {payReady && (
                <>
                  <CopyField
                    label={ETRANSFER_QUESTION_LABEL}
                    value={etPay.question}
                    tone="dark"
                    badge={ETRANSFER_ADDRESS_IS_NEW ? ETRANSFER_NEW_LABEL : undefined}
                  />
                  <CopyField
                    label={ETRANSFER_ANSWER_LABEL}
                    value={etPay.answer}
                    tone="dark"
                    badge={ETRANSFER_ADDRESS_IS_NEW ? ETRANSFER_NEW_LABEL : undefined}
                  />
                </>
              )}
            </div>

            {/* 🔴 Directly under the field it is about, and in a panel that
                actually contrasts. This instruction used to be the last of two
                12.5px paragraphs at 65% white on a dark green card — present,
                and unreadable in the sense that matters, which is that nobody
                read it. Reported as needing to be clearer.

                Both halves are real:
                  • Only the order number, because that string is the ONLY thing
                    tying an incoming e-Transfer to an order. Two orders can
                    share a total; nothing else in an Interac message is ours.
                  • Nothing else in the field, because the message travels
                    through the customer's own bank. Naming the product there
                    puts it on their banking record and can get a transfer held
                    or reversed — which costs them the order, not just us.
                Stated as what to do first, then why, because a rule without a
                reason is the kind people decide is optional. */}
            <div style={{
              marginTop: 14, padding: '12px 14px', borderRadius: 'var(--r-sm)',
              background: '#fff', color: 'var(--ink)',
              border: '2px solid var(--warn)', fontSize: 13.5, lineHeight: 1.55,
            }}>
              <strong style={{ color: 'var(--warn)', display: 'block', marginBottom: 4 }}>
                Put ONLY your order number in the message.
              </strong>
              Nothing else — no product names, not &ldquo;7OH&rdquo;, &ldquo;mitragynine&rdquo; or
              &ldquo;kratom&rdquo;, no notes. It&apos;s the only thing that matches your payment to
              your order, and the message goes through your own bank.
            </div>

            {/* 🔴 This paragraph used to read "No security question needed, as
                this account is set to auto-deposit." That was true until
                2026-10-25 and is the exact OPPOSITE of the truth now — a
                customer who follows it sends with no question we can answer
                and the money cannot be claimed. It is the most dangerous
                sentence this panel has carried, which is why the instruction
                below is a real callout and not a 12.5px aside at 65% white. */}
            {payReady && (
              <div style={{
                marginTop: 14, padding: '12px 14px', borderRadius: 'var(--r-sm)',
                background: '#fff', color: 'var(--ink)',
                border: '2px solid var(--warn)', fontSize: 13.5, lineHeight: 1.55,
              }}>
                {ETRANSFER_ADDRESS_IS_NEW && (
                  <span style={{
                    ...NEW_CHIP, display: 'inline-block', fontSize: 10, fontWeight: 800,
                    letterSpacing: '0.08em', padding: '2px 7px', borderRadius: 'var(--r-pill)',
                    marginBottom: 6,
                  }}>{ETRANSFER_NEW_LABEL}</span>
                )}
                {/* 🔴 The SWITCH chooses the sentence; it no longer chooses
                    whether the fields above exist. With autodeposit on the
                    customer is told who the payee is — a numbered company
                    they have never heard of, which is the moment a cautious
                    person abandons the transfer — and still has the password
                    in front of them in case their bank asks anyway. */}
                <strong style={{ display: 'block', marginBottom: 4 }}>
                  {etransferNoticeFor(etPay)}
                </strong>
                {ETRANSFER_SECURITY_NOTE}
              </div>
            )}

            <p style={{ fontSize: 12.5, color: 'rgba(255,255,255,.65)', marginTop: 14, lineHeight: 1.6 }}>
              Your order is processed once we receive your e-Transfer, typically fulfilled within
              1–2 business days of payment.
            </p>
          </div>
          )}

          {/* Pay by crypto. Real wallets when set; demo wallets only in ?preview=pay. */}
          {showCrypto && (() => {
            const realWallets = CRYPTO_WALLETS.length > 0;
            const choseCrypto = etransferOrder.method === 'crypto';
            // Show crypto if it's live, in preview, or the customer picked it.
            if (!realWallets && !isPreview && !choseCrypto) return null;
            const cryptoWallets = realWallets ? CRYPTO_WALLETS : (isPreview ? DEMO_CRYPTO_WALLETS : []);
            const isDemo = !realWallets && isPreview;
            // null whenever the rate is unknown OR the arithmetic can't produce a
            // sane figure — both fall back to asking the customer to convert.
            const usdc = fx ? usdFromCad(etransferOrder.total, fx.cadPerUsd) : null;
            return (
            <div className="card" style={{ padding: 24, marginBottom: 20, border: choseCrypto ? '2px solid var(--forest)' : '1px solid var(--line)' }}>
              <span className="mono" style={{ fontSize: 11, letterSpacing: '.08em', color: 'var(--forest)', textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: 10 }}>{showAll ? 'Option 3 · No fees' : 'Crypto payment'}</span>
              <h2 style={{ fontSize: 18, marginBottom: 6 }}>Pay by crypto</h2>
              {isDemo && (
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--warn)', background: 'var(--warn-bg)', borderRadius: 'var(--r-sm)', padding: '7px 10px', marginBottom: 12 }}>
                  ⚠ Preview only, sample addresses. Not shown to real customers until live wallets are set.
                </div>
              )}
              {cryptoWallets.length > 0 ? (
                <>
                  {/* 🔴 THE NETWORK WARNING IS THE MOST IMPORTANT TEXT ON THIS
                      PAGE. Client, 2026-09-09: "crypto payment instructions need
                      to make it really clear that USDC must be sent using the
                      ERC-20 network only."
                      USDC is issued natively on a dozen chains and the address
                      format is identical across every EVM one, so a wallet will
                      happily send Polygon or Arbitrum USDC to this address with
                      no warning of its own. That money does not arrive, cannot be
                      credited, and is usually unrecoverable — the worst outcome
                      anywhere on this site, and the customer's loss, not ours.
                      It was previously stated only as ` · Ethereum (ERC-20)` in
                      11px grey on the wallet row, which is a label, not a
                      warning. Red rather than amber: amber is used here for
                      "expected, don't worry" (the card statement note), and this
                      is the opposite of that.
                      ⚠️ The wrong networks are NAMED. "Use ERC-20" means nothing
                      to someone who does not know their exchange defaults to
                      TRC-20; seeing their own chain in a list of wrong ones is
                      what makes them go and look. */}
                  <div style={{ display: 'flex', gap: 9, alignItems: 'flex-start', marginBottom: 12, padding: '12px 14px', background: 'var(--forest-tint)', border: '1.5px solid var(--forest)', borderRadius: 'var(--r-sm)' }}>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--forest-text)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0, marginTop: 1 }}>
                      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                    </svg>
                    <div style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--ink)' }}>
                      <strong style={{ color: 'var(--forest-text)', display: 'block', marginBottom: 3 }}>
                        Send USDC on the Ethereum (ERC-20) network only.
                      </strong>
                      USDC also exists on Tron (TRC-20), BNB Chain (BEP-20), Solana, Polygon,
                      Arbitrum and Base. Coins sent on any of those will <strong>not reach us</strong>,
                      cannot be credited to your order, and are usually impossible to recover.
                      <strong> Check the network your wallet or exchange is set to before you send.</strong>
                    </div>
                  </div>
                  <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.55, marginBottom: 12 }}>
                    {usdc !== null
                      ? <>Send the USDC amount below to the wallet address, on that network. Once sent, email your order number to us so we can confirm your payment.</>
                      : <>Convert your order total to USD, then send that amount to the wallet below, on that network. Once sent, email your order number to us so we can confirm your payment.</>}
                  </p>
                  {/* The same three values the other two methods expose, and for
                      the same reason: they get retyped into a wallet app and an
                      email, and a mistyped order number is a payment that cannot
                      be matched to an order. */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                    {/* 🔴 The converted amount comes FIRST, because it is the
                        number they actually send — but the CAD total stays right
                        under it, because that is the amount owed and the USD
                        figure is a convenience at a stated rate. See fx.ts.
                        Rendered only when /api/fx answered: a blank or a $0.00
                        beside a wallet address is worse than the old copy. */}
                    {usdc !== null && (
                      <CopyField label="Amount to send (USDC)" value={usdc.toFixed(2)} mono />
                    )}
                    <CopyField label="Order total" value={`$${etransferOrder.total.toFixed(2)} CAD`} />
                    <CopyField label="Order number" value={etransferOrder.orderNumber} mono />
                    {/* 🔴 `contactEmail`, NOT `etransferEmail`. This asks the
                        customer to send a MESSAGE, and since 2026-10-09 the
                        e-Transfer address is a bank auto-deposit address rather
                        than an inbox anyone opens. The two were the same string
                        for the life of the store, so this line read correctly
                        while being wrong; pointed at the deposit address it
                        would mean crypto payments nobody ever confirms. */}
                    <CopyField label="Email confirmation to" value={SITE.contactEmail} />
                  </div>
                  {/* ⚠️ The rate and its DATE are named, and the figure is called
                      approximate. Bank of Canada publishes once per business day,
                      so on a Sunday this can be Friday's rate — stating which day
                      is what keeps that honest, and citing the central bank is
                      something a customer can actually go and check. Without
                      this line the number reads as a price we are committing to,
                      and "your site said 26.58" is an argument with no answer. */}
                  {usdc !== null && fx && (
                    <p style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.5, marginTop: -6, marginBottom: 14 }}>
                      Approximate, converted at the Bank of Canada rate for {fxDateLabel(fx.date)}
                      {' '}(US$1.00 = ${fx.cadPerUsd.toFixed(4)} CAD). Your order total of{' '}
                      <strong>${etransferOrder.total.toFixed(2)} CAD</strong> is the amount owed — if
                      the rate has moved, send whatever equals that.
                    </p>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {cryptoWallets.map(w => <CryptoRow key={w.symbol} w={w} />)}
                  </div>
                </>
              ) : (
                <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.55 }}>
                  Thanks! We&apos;ll email the wallet address for your <strong>${etransferOrder.total.toFixed(2)} CAD</strong> crypto payment to <strong>{etransferOrder.email}</strong> shortly, referencing order <span className="mono" style={{ fontWeight: 700 }}>{etransferOrder.orderNumber}</span>.
                </p>
              )}
            </div>
            );
          })()}

          {/* Below the payment instructions, never above: paying is this
              screen's job. Never on the preview, which is not an order. */}
          {!isPreview && <PostOrderInvite email={etransferOrder.email} subscribed={etransferOrder.subscribed} />}

          <div style={{ textAlign: 'center' }}>
            <Link href="/shop" onClick={() => { try { localStorage.removeItem('7oh_last_order'); } catch {} }} className="btn btn-ghost">Continue shopping</Link>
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
          <div style={{ maxWidth: 380, margin: '0 auto' }}>
            {/* A cart whose only lines were retired products ends up here, and
                "Your cart is empty" on its own reads as the site having lost
                it. */}
            {removedUnavailable > 0 && <RemovedNotice n={removedUnavailable} />}
            <div style={{ width: 76, height: 76, borderRadius: '50%', background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', margin: '0 auto 24px', border: '1px solid var(--line)' }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/>
                <line x1="3" y1="6" x2="21" y2="6"/>
                <path d="M16 10a4 4 0 01-8 0"/>
              </svg>
            </div>
            <h1 className="display" style={{ fontSize: 30, marginBottom: 10 }}>Your cart is empty</h1>
            <p style={{ fontSize: 15, color: 'var(--ink-3)', lineHeight: 1.6, marginBottom: 28 }}>
              Browse our research-grade 7OH products to get started.
            </p>
            <Link href="/shop" className="btn btn-primary btn-lg">Shop the catalog</Link>
            <div className="nl-inline-card" style={{ marginTop: 36, textAlign: 'left' }}>
              <NewsletterInline placement="cart" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rise">
      <div className="wrap cart-safe-bottom" style={{ padding: '40px 32px 80px' }}>
        <StepBar step={step} />

        <div className="grid-cart-layout">
          {/* Main */}
          <div>
            {step === 'cart' ? (
              <>
                {removedUnavailable > 0 && <RemovedNotice n={removedUnavailable} />}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
                  {cartProducts.map(({ id, qty, pack, product }) => product && (
                    <div key={`${id}::${pack ?? 1}`} className="card cart-item-row" style={{ padding: '14px 18px' }}>
                      <LineThumb product={product} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <h3 style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 3 }}>{product.name}</h3>
                        <p style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>
                          {(pack ?? 1) > 1 ? `${packTierLabel(pack ?? 1, product.unit)} · $${packPrice(product, pack ?? 1).toFixed(2)} ea` : product.sub}
                        </p>
                      </div>
                      <div className="cart-item-controls">
                        <div style={{ display: 'flex', alignItems: 'center', border: '1px solid var(--line)', borderRadius: 99, overflow: 'hidden' }}>
                          {/* Named: "−", "+" and a bare ✕ repeated down a list
                              tell a screen-reader user which control they are on
                              but not which product it acts on. */}
                          <button onClick={() => changeQty(id, qty - 1, pack, qty)} aria-label={qty === 1 ? `Remove ${product.name}` : `One fewer ${product.name}`} style={{ padding: '7px 12px', fontSize: 16, color: 'var(--ink-2)' }}>−</button>
                          <span className="tnum" style={{ width: 24, textAlign: 'center', fontWeight: 600, fontSize: 14 }}>{qty}</span>
                          <button
                            onClick={() => changeQty(id, Math.min(20, qty + 1), pack, qty)}
                            aria-label={`One more ${product.name}`}
                            style={{ padding: '7px 12px', fontSize: 16, color: qty >= 20 ? 'var(--ink-4)' : 'var(--ink-2)' }}
                            disabled={qty >= 20}
                          >+</button>
                        </div>
                        <span className="display" style={{ fontSize: 17, fontWeight: 700, minWidth: 68, textAlign: 'right' }}>
                          ${(packPrice(product, pack ?? 1) * qty).toFixed(2)}
                        </span>
                        <button onClick={() => removeLine(id, pack, qty)} style={{ padding: 6, color: 'var(--ink-4)' }} title="Remove" aria-label={`Remove ${product.name} from your cart`}>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                            <path d="M18 6L6 18M6 6l12 12"/>
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: 'var(--sage-tint)', borderRadius: 'var(--r-sm)', marginBottom: 18, fontSize: 13, color: 'var(--ink-3)', border: '1px solid var(--line)' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="1" y="3" width="15" height="13"/><path d="M16 8h4l3 5v3h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
                  </svg>
                  <span>
                    Ships to any Canadian address. <strong>Shipping options and tax</strong> are calculated at checkout.
                  </span>
                </div>
                <button className="btn btn-primary continue-cta-desktop" onClick={() => setStep('checkout')}>
                  Continue to checkout →
                </button>
                {/* Newsletter, on the CART step only (owner's to-do
                    2026-10-22). After the Continue button, never before it —
                    nothing on this screen may sit between the customer and
                    checkout. Not repeated on the checkout step, which already
                    carries the opt-in tickbox; two asks one screen apart is
                    the same question twice. */}
                <div className="nl-inline-card" style={{ marginTop: 28 }}>
                  <NewsletterInline placement="cart" />
                </div>
              </>
            ) : (
              /* Checkout form */
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Express purchase: say the cart is safe — but ONLY when there
                    is a cart to be worried about.
                    🔴 **The empty-cart branch was noise and is gone** (reported
                    2026-09-22: *"why is there 'Buying this item on its own.
                    Checking out this item only.' in checkout???"*). This panel
                    exists for one reason: after Buy it now the customer sees a
                    single item at checkout while the header badge still counts
                    their basket, which reads as the cart having lost something.
                    With an empty cart there is no discrepancy — the badge says
                    one, checkout shows one — so the message answered a question
                    nobody could have, and "checking out this item only" beside
                    a single visible item is a sentence that carries nothing.
                    ⚠️ The `cartItems.length > 0` half is now the GATE rather
                    than a branch inside it, so there is no wording left that can
                    render without the contrast that justifies it. */}
                {expressMode && cartItems.length > 0 && (
                  <div className="card" style={{ padding: '14px 18px', display: 'flex', gap: 10, alignItems: 'flex-start', borderLeft: '3px solid var(--forest)' }}>
                    <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>
                      <strong>Buying this item on its own.</strong>{' '}
                      Your cart is saved and untouched —{' '}
                      <button
                        type="button"
                        onClick={() => { clearBuyNow(); setStep('cart'); }}
                        style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--forest)', textDecoration: 'underline', cursor: 'pointer' }}
                      >
                        check out everything instead
                      </button>.
                    </div>
                  </div>
                )}
                {/* Shipping card */}
                <div className="card" style={{ padding: 28 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--forest)', color: '#fff', display: 'inline-grid', placeItems: 'center', fontSize: 11, fontWeight: 700, flexShrink: 0 }}>1</span>
                    Shipping information
                  </h2>
                  {savedAddresses.length > 0 && (
                    <div style={{ marginBottom: 20 }}>
                      <label style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Saved addresses</label>
                      <select
                        value={selectedSavedId}
                        onChange={e => applyAddress(e.target.value)}
                        style={{
                          width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5,
                          border: '1px solid var(--line)', borderRadius: 'var(--r-sm)',
                          background: 'var(--card)', color: 'var(--ink)',
                        }}
                      >
                        <option value="">— Enter new address —</option>
                        {savedAddresses.map(a => (
                          <option key={a.id} value={a.id}>
                            {a.label ? `${a.label} · ` : ''}{a.street}, {a.city}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="grid-2col-cart">
                      <FormField label="Full name" name="name" autoComplete="name" required value={form.name} onChange={v => setF('name', v)} placeholder="Your name" error={errors.name} />
                      <FormField label="Email" name="email" autoComplete="email" inputMode="email" required value={form.email} onChange={v => setF('email', v)} placeholder="you@email.com" type="email" error={errors.email} />
                    </div>
                    {/* type="tel" so a phone shows the number pad. The hint says
                        why it is being asked for — a required phone field with no
                        explanation reads as marketing, and this one is not. */}
                    <FormField label="Phone" name="tel" autoComplete="tel" inputMode="tel" required value={form.phone} onChange={v => setF('phone', v)}
                      placeholder="(250) 555-0134" type="tel" error={errors.phone}
                      hint="For the courier, in case there's a problem delivering." />
                    <FormField label="Street address" name="street-address" autoComplete="street-address" required value={form.address} onChange={v => setF('address', v)} placeholder="123 Main Street" error={errors.address} />
                    {/* 🔴 Apartment / unit (owner, 2026-09-06). Optional and
                        unvalidated: a house has none, so requiring it would
                        block most orders, and there is no format to check —
                        "Apt 4", "#12" and "Unit B, buzz 204" are all real
                        answers. It carries to the carrier as address line 2,
                        which is the line couriers read; without it a parcel for
                        a fourth-floor apartment reaches the building and stops.
                        `autoComplete="address-line2"` so a browser fills it
                        from a saved address rather than making them type it.

                        🔴 The label names DELIVERY INSTRUCTIONS too (client,
                        2026-09-13). This is the only field on the form that
                        reaches the driver, and customers were putting "buzz
                        204" and "leave at side door" in Additional notes below
                        — which goes nowhere near the label. Naming both jobs on
                        the field that can do them is the fix; the notes field's
                        own label now says the opposite in as many words.

                        ⚠️ `maxLength` matches the 80 `shipping.ts` slices
                        `street2` to, and that is deliberate rather than tidy.
                        Without it a long instruction is accepted, stored on the
                        order in full, and then silently cut on the label — so
                        the customer, the admin screen and the parcel disagree,
                        and only the parcel is wrong. The cap has to be visible
                        at the one moment it can still be worked around.

                        ⚠️ TWO examples in the placeholder, not three. A third
                        ("leave at side door") is clipped by the input's own
                        width at 390px — measured, not guessed — and a
                        placeholder whose end is cut off reads as the page being
                        broken. The two that fit already make the point: a unit
                        number OR an instruction. */}
                    <FormField
                      label="Apartment or unit number / additional delivery instructions"
                      name="address-line2"
                      autoComplete="address-line2"
                      maxLength={30}
                      value={form.unit}
                      onChange={v => setF('unit', v)}
                      placeholder="Apt 4 · buzz 204 (optional)"
                      hint="Printed on the shipping label. 30 characters max — the carrier refuses more and the label won’t print."
                    />
                    <div className="grid-3col-cart">
                      <FormField label="City" name="city" autoComplete="address-level2" required value={form.city} onChange={v => setF('city', v)} placeholder="Vancouver" error={errors.city} />
                      <div>
                        {/* ⚠️ This select is hand-rolled rather than a FormField
                            (it holds a <select>), so its error state has to be
                            written out here — it previously had NONE, which
                            meant a province error could be set and never
                            rendered: the customer would press Place order and
                            see nothing change. Same a11y wiring as FormField,
                            spelled out for the same reason. */}
                        <label htmlFor="province" style={{ fontSize: 12.5, color: errors.province ? 'var(--warn)' : 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Province</label>
                        <select
                          id="province"
                          name="province"
                          autoComplete="address-level1"
                          value={form.province}
                          onChange={e => setF('province', e.target.value)}
                          aria-invalid={errors.province ? true : undefined}
                          aria-describedby={errors.province ? 'province-msg' : undefined}
                          style={{
                            width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5,
                            border: `1px solid ${errors.province ? 'var(--warn)' : 'var(--line)'}`,
                            borderRadius: 'var(--r-sm)', background: 'var(--card)', color: 'var(--ink)',
                          }}
                        >
                          {['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT'].map(p => (
                            <option key={p}>{p}</option>
                          ))}
                        </select>
                        {errors.province && (
                          <span id="province-msg" style={{ fontSize: 12, color: 'var(--warn)', display: 'block', marginTop: 5, lineHeight: 1.45 }}>
                            {errors.province}
                          </span>
                        )}
                      </div>
                      <FormField label="Postal code" name="postal-code" autoComplete="postal-code" required value={form.postal} onChange={v => setF('postal', v)} placeholder="V9R 1A1" error={errors.postal} />
                    </div>
                    {/* 🔴 Additional notes (owner, 2026-09-06). Last in the
                        block on purpose: it is the only optional prose field
                        here, and putting it above the address would have people
                        reading and skipping it before the fields that actually
                        have to be filled in.

                        🔴 The LABEL now says this does not reach the courier
                        (client, 2026-09-13: change it to "Additional order notes
                        for us only (this will not be printed on the shipping
                        label)"). It was only in the hint, and a hint is read
                        after the box has been typed in — by which point the
                        customer has already written "buzz 204" somewhere the
                        driver will never see it. Nothing sends this field to
                        Shippo or ClickShip, so the field's own existence was
                        doing the misleading; the unit line above is the one that
                        reaches the label, and its label now says so too.

                        ⚠️ The hint no longer repeats the label. It was "Goes to
                        us, not the courier — for delivery instructions, use the
                        apartment or unit line above", which after the relabel is
                        the same sentence twice, a few pixels apart — the trap
                        the Ship modal section records. What is left is the half
                        the label does not carry: where instructions DO go. */}
                    <FormField
                      label="Additional order notes for us only (this will not be printed on the shipping label)"
                      name="order-notes"
                      multiline
                      maxLength={500}
                      value={form.notes}
                      onChange={v => setF('notes', v)}
                      placeholder="Anything we should know about this order (optional)"
                      hint="Delivery instructions go in the apartment or unit line above."
                    />

                    {/* 🔴 Newsletter opt-in. A buyer is the most valuable
                        audience the store has, and until now they reached the
                        list only by separately finding the subscribe box on
                        the home page — so the proven customers were the ones
                        NOT on it.

                        🔴 UNTICKED, and that is CASL rather than taste: the
                        law requires express consent and a pre-ticked box is
                        not consent under it. `defaultChecked` is deliberately
                        absent; a controlled `checked={form.subscribe}` over
                        state that starts `false` is what makes that true by
                        construction rather than by remembering.

                        ⚠️ A real <label> wrapping the input, so the whole line
                        is a hit target. The box alone is ~16px, well under the
                        44px guideline, on a page that is ~99% phones — and a
                        tickbox that is hard to hit reads as one that does not
                        work. It carries ONE control, so wrapping is correct
                        here where it was wrong for ImageField's three. */}
                    <label
                      style={{
                        display: 'flex', alignItems: 'flex-start', gap: 10,
                        marginTop: 14, padding: '10px 2px', cursor: 'pointer',
                        fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.45,
                      }}
                    >
                      <input
                        type="checkbox"
                        name="subscribe"
                        checked={form.subscribe}
                        onChange={e => setF('subscribe', e.target.checked)}
                        style={{ width: 18, height: 18, marginTop: 1, flexShrink: 0, accentColor: 'var(--forest)' }}
                      />
                      <span>
                        {/* 🔴 Sells the BENEFIT, not the mechanism (owner's
                            to-do, 2026-10-22). One shared string — see
                            signupCopy.ts — and it promises only what campaigns
                            already deliver: no figure, no timing, never a
                            welcome discount. Inventing one here would be a cost
                            the owner never agreed to, made at the moment of
                            purchase. Pinned by `checkoutOptIn.test.ts`. */}
                        <strong style={{ fontWeight: 650, color: 'var(--ink)' }}>{SIGNUP_BENEFIT}</strong>
                        <span style={{ display: 'block', color: 'var(--ink-3)', fontSize: 12.5, marginTop: 2 }}>
                          {SIGNUP_FINE_PRINT}
                        </span>
                      </span>
                    </label>
                  </div>
                </div>

                {/* Shipping method — live carrier rates once enough of the
                    address is entered; silently absent otherwise (flat-rate
                    fallback keeps working, see the `shipping` calc above). */}
                {ratesLoading && liveRates.length === 0 && (
                  <div className="card" style={{ padding: '16px 28px', fontSize: 13.5, color: 'var(--ink-3)' }}>
                    Getting live shipping rates…
                  </div>
                )}
                {ratesUnavailable && !ratesLoading && (
                  <div className="card" style={{ padding: '14px 28px', fontSize: 13, color: 'var(--ink-2)', borderLeft: '3px solid var(--warn)' }}>
                    {/* Interpolated, never typed. This is the one customer-facing
                        place allowed to name a shipping price, and a literal here
                        goes stale the moment the fallback changes — which is
                        exactly what it did at $12. */}
                    We couldn&apos;t get live carrier rates for this address just now, so a
                    flat ${FLAT_RATE_FALLBACK} shipping rate applies. It is usually temporary.
                    <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      {/* 🔴 A BUTTON, never "refresh the page" — which is what was
                          asked for (Kyle, 2026-09-14) and would have cost the order
                          it was meant to save. `form` is plain useState initialised
                          empty, so a reload wipes name, email, phone, street, unit,
                          city and postal: seven fields retyped on a phone, at the
                          last screen before paying. This re-runs the same quote in
                          place and keeps every one of them. */}
                      <button type="button" className="btn btn-sm btn-ghost"
                        onClick={() => setRetryNonce(n => n + 1)}
                        style={{ fontSize: 12.5 }}>
                        Try again
                      </button>
                      <span style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>
                        Or check the street and postal code above.
                      </span>
                    </div>
                  </div>
                )}
                {liveRates.length > 0 && (
                  <div className="card" style={{ padding: 28 }}>
                    <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 16 }}>Shipping method</h2>

                    {/* 🔴 ABOVE the options, not below them, and not in the payment
                        section where this used to live as 12.5px grey text at the
                        end of a paragraph about cutoff times. It was reported as
                        "not very clear right now and could be easily overlooked",
                        which it was: a customer reads a delivery estimate, picks
                        on that basis, and never scrolls to the sentence qualifying
                        it. A disclaimer that arrives after the decision is not a
                        disclaimer.

                        Deliberately amber and not red. Red on a checkout screen
                        reads as "something is wrong with your order" and makes
                        people stop; this is a caveat, not an error. Same colour
                        the unpaid-order warning already uses. */}
                    <div style={{
                      marginBottom: 16, padding: '12px 14px',
                      background: 'var(--warn-bg)',
                      border: '1px solid rgba(160,82,8,.3)',
                      borderRadius: 'var(--r-sm)', fontSize: 13, lineHeight: 1.55,
                    }}>
                      <strong style={{ color: 'var(--warn)' }}>
                        Delivery times are estimates, not guarantees.
                      </strong>{' '}
                      Once a parcel is with the carrier, how long it takes is out of our
                      hands — weather, volume and remote routes all move it. For the best
                      chance of arriving fastest, choose{' '}
                      <strong>Purolator Express</strong>.
                    </div>

                    {/* The choice still matters above the threshold — it decides
                        how fast the parcel moves, and priceOrder keeps the label
                        so the warehouse ships by it. Only the prices go, because
                        a carrier price beside a radio while the summary says
                        "Free" is a contradiction the customer has to resolve. */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {liveRates.map(r => {
                        const key = `${r.provider}:${r.id}`;
                        const active = selectedRateKey === key;
                        return (
                          <label key={key} style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, padding: '12px 16px',
                            border: `1.5px solid ${active ? 'var(--forest)' : 'var(--line)'}`,
                            borderRadius: 'var(--r)',
                            background: active ? 'var(--sage-tint)' : 'var(--card)',
                            cursor: 'pointer',
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <input type="radio" name="shipRate" checked={active} onChange={() => setSelectedRateKey(key)} style={{ accentColor: 'var(--forest)', flexShrink: 0 }} />
                              <div>
                                <div style={{ fontSize: 14, fontWeight: 600 }}>{r.carrier} · {r.service}</div>
                                {/* 🔴 "Must use for PO Boxes" on Canada Post. Neither
                                    Purolator nor UPS delivers to a PO box, so a customer
                                    with a PO box address who picks one of them gets a
                                    parcel that cannot be delivered — and only finds out
                                    days later, when it is a refund or a re-ship. The
                                    constraint belongs on the screen where the choice is
                                    made, not in a shipping FAQ nobody opens mid-checkout.
                                    Text comes from CARRIER_NOTES so it can't drift from
                                    the rate filtering beside it. */}
                                {carrierNote(r.carrier) && (
                                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--forest)', marginTop: 2 }}>
                                    {carrierNote(r.carrier)}
                                  </div>
                                )}
                                {r.days != null && (
                                  <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                                    ~{r.days} business day{r.days === 1 ? '' : 's'} · estimate only
                                  </div>
                                )}
                              </div>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: 14, flexShrink: 0 }}>
                              ${r.amount.toFixed(2)}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Payment card */}
                <div className="card" style={{ padding: 28 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--forest)', color: '#fff', display: 'inline-grid', placeItems: 'center', fontSize: 11, fontWeight: 700, flexShrink: 0 }}>2</span>
                    Payment method
                  </h2>
                  {etDetailsBox && <div style={{ marginBottom: 16 }}>{etDetailsBox}</div>}
                  {form.paymentMethod === 'etransfer' && <div style={{ marginBottom: 20, marginTop: 20 }}>{renderEtMemoBox(false, true)}</div>}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {([
                      { id: 'card' as PaymentMethod, label: 'Credit / Debit card', sub: 'Visa, Mastercard, Amex. Pay securely after ordering', Icon: IconCard },
                      {
                        id: 'etransfer' as PaymentMethod,
                        label: 'Interac e-Transfer',
                        // 🔴 The address is BOLD and carries the chip, one screen
                        // before the panel that repeats both. Asked for directly,
                        // and it is the earlier of the two moments a returning
                        // customer could notice the account moved — by the time
                        // they reach the payment panel they have already decided
                        // how they are paying.
                        sub: (
                          <>
                            Send to <strong style={{ color: 'var(--ink)', fontWeight: 700 }}>{SITE.etransferEmail}</strong>
                            {ETRANSFER_ADDRESS_IS_NEW && (
                              <span style={{
                                ...NEW_CHIP,
                                fontSize: 9.5,
                                fontWeight: 800,
                                letterSpacing: '0.08em',
                                padding: '1px 5px',
                                borderRadius: 'var(--r-pill)',
                                marginLeft: 5,
                                whiteSpace: 'nowrap',
                              }}>{ETRANSFER_NEW_LABEL}</span>
                            )}
                            {' '}after ordering
                          </>
                        ),
                        Icon: IconTransfer,
                      },
                      { id: 'crypto' as PaymentMethod, label: 'Crypto', sub: 'USDC. Wallet details after ordering', Icon: IconTransfer },
                    ] as const).map(method => {
                      const active = form.paymentMethod === method.id;
                      return (
                        <label key={method.id} style={{
                          display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px',
                          border: `1.5px solid ${active ? 'var(--forest)' : 'var(--line)'}`,
                          borderRadius: 'var(--r)',
                          background: active ? 'var(--sage-tint)' : 'var(--card)',
                          cursor: 'pointer',
                          transition: 'all .15s',
                        }}>
                          <input
                            type="radio"
                            name="payment"
                            value={method.id}
                            checked={active}
                            onChange={() => setF('paymentMethod', method.id)}
                            style={{ accentColor: 'var(--forest)', flexShrink: 0 }}
                          />
                          {/* 🔴 The method's own colour, and ONLY while the row
                              is unselected. Colour in this control already
                              means *selected* — red border, tinted ground, red
                              radio — so the selected state is left exactly as
                              it was and this is purely additive. Unselected is
                              also when the customer is actually comparing the
                              three, and e-Transfer and crypto share
                              `IconTransfer`, so until now the only thing
                              telling those two apart was the words.
                              `card` resolves to `--ink-3`, i.e. the grey this
                              drew before, so that row is unchanged either way.
                              One source for both surfaces — see
                              `paymentMethod.ts`, which the Orders table reads
                              for the same three colours. */}
                          <span style={{ color: active ? 'var(--forest)' : paymentMethodColor(method.id) }}>
                            <method.Icon />
                          </span>
                          <div>
                            <div style={{ fontSize: 14.5, fontWeight: 600 }}>{method.label}</div>
                            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{method.sub}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  {/* Checkout notices — general shipping disclaimer always shown;
                      payment-specific notes adapt to the method selected above. */}
                  <div style={{ marginTop: 16, padding: '12px 14px', background: 'var(--paper-2)', borderRadius: 'var(--r-sm)', fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.6 }}>
                    {/* The "estimates, not guaranteed" half now leads the Shipping
                        method block above, in amber, where the choice is actually
                        made. Saying it again here read as repetition when both
                        were on screen — and repetition is how a caveat starts
                        being skipped. It stays in this sentence only when there
                        are no live rates, because then the block above does not
                        render at all and this is the only place it is said. */}
                    <p style={{ margin: 0 }}>
                      {liveRates.length === 0 && <>Shipping times are estimates, not guaranteed. </>}
                      Orders placed before <strong>2:00 PM PT</strong> on a business day ship the same day; times shown are business days and don&apos;t include weekends or holidays. There&apos;s no delivery on weekends, so weekend orders are processed and shipped the next business day.
                    </p>
                    {/* 🔴 NOT shown when the card is charged here. It tells
                        the customer their order waits for a payment they must
                        go and send — true for e-Transfer and crypto, and the
                        opposite of the truth once the card is taken at
                        checkout. Gated on `cardReady`, which is the form
                        having actually mounted, so it reappears by itself
                        whenever the native flow is unavailable. */}
                    {((form.paymentMethod === 'card' && !cardReady) || form.paymentMethod === 'etransfer' || form.paymentMethod === 'crypto') && (
                      <p style={{ margin: '8px 0 0', fontWeight: 600, color: 'var(--warn)' }}>
                        Please don&apos;t place an order unless you&apos;re able to send payment right away. Your order won&apos;t be processed until we receive it.
                      </p>
                    )}
                    {/* The card fields themselves. Renders null unless Square
                        is configured AND allowed on this host, so on the live
                        storefront today this is nothing at all. */}
                    {form.paymentMethod === 'card' && (
                      <SquareCardForm ref={cardRef} onStatus={setCardStatus} />
                    )}
                    {form.paymentMethod === 'card' && cardReady && (
                      <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--ink-3)' }}>
                        Your card is charged when you place the order. Nothing further to do afterwards.
                      </p>
                    )}
                    {(form.paymentMethod === 'card' || form.paymentMethod === 'debit') && (
                      <p style={{ margin: '8px 0 0' }}>
                        Your card statement will show <strong>&ldquo;Ember Peaks Inc.&rdquo;</strong> as the vendor, which is expected.
                      </p>
                    )}
                    {/* 🔴 This said "Your e-Transfer is set to auto-deposit,
                        so no security answer is needed." It was TRUE until
                        2026-10-25 and became the opposite of the truth when
                        the account came off autodeposit.

                        🔑 It is also the sentence that proves the invariant in
                        `etransferPayment.test.ts` was worth writing: a hand
                        search for "security question" does not find it,
                        because it says security *answer*. The rule found it;
                        reading would not have. */}
                    {/* ⚠️ The security-question half is gated on the live
                        setting, because it is a CLAIM about what the customer
                        will be asked to do. Left unconditional it becomes
                        false the moment auto-deposit is switched back on, and
                        a promise of a step that never comes reads as the
                        checkout being broken. Waits for `payReady` so it
                        cannot assert one thing and then the other. */}
                    {form.paymentMethod === 'etransfer' && payReady && (
                      <p style={{ margin: '8px 0 0' }}>
                        You&apos;ll get the payment details after ordering
                        {etPay.autodeposit ? '' : <>, including a <strong>security question you&apos;ll need to set</strong></>}
                        {' '}— and the message field must contain{' '}
                        <strong>only your order number</strong>, nothing else.
                      </p>
                    )}
                    {form.paymentMethod === 'crypto' && (
                      <p style={{ margin: '8px 0 0' }}>
                        Convert your order total to USD before sending, and email us your order number once payment is sent.
                      </p>
                    )}
                  </div>

                  {/* role="alert" so it is announced the moment it appears. It
                      sits beside the button just pressed, which is where the
                      customer is looking — the field errors are above, often off
                      screen on a phone. */}
                  {formError && (
                    <p role="alert" style={{ marginTop: 12, fontSize: 13, color: 'var(--warn)', padding: '10px 14px', background: 'var(--warn-bg)', borderRadius: 'var(--r-sm)' }}>{formError}</p>
                  )}

                  {/*
                    🔴 THE WAY OUT. Holding somebody on a card that keeps being
                    refused is a checkout they cannot finish — their bank may
                    simply be saying no, and the order already exists and is
                    payable. This hands them the e-Transfer and crypto panels
                    for the order they have already placed, without charging
                    anything or placing a second one.
                  */}
                  {heldOrder && (
                    <button
                      className="btn btn-ghost"
                      style={{ marginTop: 10, width: '100%', fontSize: 13.5 }}
                      onClick={() => {
                        const held = heldOrder;
                        if (!held) return;
                        holdOrder(null);
                        if (expressMode) clearBuyNow(); else clearCart();
                        const order: EtransferOrder = {
                          orderNumber: held.orderNumber,
                          total: held.total,
                          email: form.email,
                          // 🔴 UNSET, never the card again. `method` is what
                          // picks which panel renders, so carrying 'card'
                          // through showed this customer the card panel alone
                          // — the one method that has just refused them — on
                          // the button that promises the others. Unset means
                          // "choose how to pay", which is the offer being made.
                          method: undefined,
                          subscribed: form.subscribe === true,
                          payError: formError || undefined,
                        };
                        try {
                          localStorage.setItem('7oh_last_order', JSON.stringify(order));
                          window.history.replaceState(null, '', `/cart?order=${encodeURIComponent(order.orderNumber)}`);
                        } catch {}
                        setEtransferOrder(order);
                      }}
                    >
                      Pay another way instead — your order is saved
                    </button>
                  )}


                  <div style={{ display: 'flex', gap: 12, marginTop: 20 }}>
                    <button className="btn btn-ghost" style={{ flexShrink: 0 }} onClick={() => setStep('cart')}>← Back</button>
                    {/* 🔴 Held while a carrier quote is still coming — see
                        `quotePending`. The label says which of the two states
                        it is in, because a red button that does nothing when
                        pressed reads as the checkout being broken, and that is
                        the complaint this whole area keeps producing. */}
                    <button
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      onClick={handleCheckout}
                      disabled={submitting || quotePending || etAckMissing}
                    >
                      {submitting ? 'Processing…' : quotePending ? 'Checking shipping…' : etAckMissing ? ETRANSFER_MEMO_ACK_BUTTON : 'Place order'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Order summary */}
          <div className={`card cart-summary-card${step === 'checkout' ? ' cart-summary-top' : ''}`} style={{ padding: 24, position: 'sticky', top: 88, alignSelf: 'start' }}>
            {/* Above the summary heading, so it's the first thing read in the
                panel that holds the money — and it lands in the same place on
                both layouts, the summary being a sticky sidebar on desktop and
                stacked above the form on mobile. */}
            <DiscreetPackaging />
            <h2 style={{ fontSize: 11, fontWeight: 700, marginBottom: 18, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontFamily: 'var(--mono)' }}>Order summary</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 18 }}>
              {cartProducts.map(({ id, qty, pack, product }) => product && (
                <div key={`${id}::${pack ?? 1}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5 }}>
                  {/* Also here, not just the line rows above: this summary is the
                      panel that stays on screen through Shipping & Payment, so on
                      step 2 it is the ONLY place the order is shown. */}
                  <LineThumb product={product} size={34} />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <span style={{ color: 'var(--ink-2)' }}>{product.name}{(pack ?? 1) > 1 ? ` (${packTierLabel(pack ?? 1, product.unit)})` : ''}</span>
                      <span style={{ fontWeight: 600, flexShrink: 0 }}>${(packPrice(product, pack ?? 1) * qty).toFixed(2)}</span>
                    </div>
                    {/* Editable only on step 2. There, the summary is the ONLY
                        place the order appears — the itemised rows are replaced
                        by the address form, so without these you could not
                        change a quantity or drop an item without going back.
                        On step 1 the rows are right there with the same
                        controls, so repeating them here put two identical
                        steppers for one product a couple of inches apart. The
                        quantity still shows, as plain text. */}
                    {step === 'checkout' ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', border: '1px solid var(--line)', borderRadius: 99, overflow: 'hidden' }}>
                          {/* At qty 1 this removes the line: setQty() treats 0 as a
                              removal, matching how the rows above already behave. */}
                          <button
                            onClick={() => changeQty(id, qty - 1, pack, qty)}
                            aria-label={qty === 1 ? `Remove ${product.name}` : `One fewer ${product.name}`}
                            style={{ padding: '2px 10px', fontSize: 15, color: 'var(--ink-2)', background: 'none', border: 'none', cursor: 'pointer' }}
                          >−</button>
                          <span className="tnum" style={{ width: 22, textAlign: 'center', fontWeight: 600, fontSize: 12.5 }}>{qty}</span>
                          <button
                            onClick={() => changeQty(id, Math.min(20, qty + 1), pack, qty)}
                            disabled={qty >= 20}
                            aria-label={`One more ${product.name}`}
                            style={{ padding: '2px 10px', fontSize: 15, color: qty >= 20 ? 'var(--ink-4)' : 'var(--ink-2)', background: 'none', border: 'none', cursor: qty >= 20 ? 'default' : 'pointer' }}
                          >+</button>
                        </div>
                        <button
                          onClick={() => removeLine(id, pack, qty)}
                          aria-label={`Remove ${product.name} from your order`}
                          style={{ fontSize: 11.5, color: 'var(--ink-4)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                        >Remove</button>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--ink-4)', fontSize: 12.5 }}>×{qty}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <hr className="rule" style={{ marginBottom: 14 }} />

            {/* Promo code */}
            {promoApplied ? (
              /* 🔴 Brand red, not --sage-tint. This is the "your code worked,
                 here is what you saved" panel, and red type on a near-white
                 grey card read as disabled rather than as brand — the owner's
                 word for it was faded. The border carries the colour too, or a
                 tinted fill on a white summary card has no edge. */
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--forest-tint)', borderRadius: 'var(--r-sm)', marginBottom: 12, border: '1px solid var(--forest-line)' }}>
                <div>
                  <span style={{ fontSize: 12, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--forest)' }}>{promoApplied.code}</span>
                  <span style={{ fontSize: 12, color: 'var(--forest)', marginLeft: 8 }}>−${promoApplied.savings.toFixed(2)}</span>
                </div>
                <button onClick={() => setPromoApplied(null)} style={{ fontSize: 11, color: 'var(--ink-4)', background: 'none', border: 'none', cursor: 'pointer' }}>Remove</button>
              </div>
            ) : (
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={promoCode}
                    onChange={e => { setPromoCode(e.target.value.toUpperCase()); setPromoError(''); }}
                    onKeyDown={e => e.key === 'Enter' && applyPromo()}
                    placeholder="Promo code"
                    /* minWidth 0 for the same reason as the points input below. */
                    style={{ flex: 1, minWidth: 0, padding: '9px 12px', fontFamily: 'var(--mono)', fontSize: 13, border: `1px solid ${promoError ? 'var(--warn)' : 'var(--line)'}`, borderRadius: 'var(--r-sm)', background: 'var(--card)', color: 'var(--ink)', outline: 'none', textTransform: 'uppercase' }}
                  />
                  <button className="btn btn-ghost btn-sm" onClick={applyPromo} disabled={promoLoading || !promoCode.trim()} style={{ flexShrink: 0, fontSize: 13 }}>
                    {promoLoading ? '…' : 'Apply'}
                  </button>
                </div>
                {promoError && <p style={{ fontSize: 12, color: 'var(--warn)', marginTop: 4 }}>{promoError}</p>}
              </div>
            )}

            {/* Loyalty points — only for signed-in shoppers with a balance */}
            {loyalty.enabled && loyalty.signedIn && loyalty.balance > 0 && (
              effectivePoints > 0 ? (
                /* Same panel as the promo one directly above it — they sit
                   stacked, so a grey one under a red one would look broken. */
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--forest-tint)', borderRadius: 'var(--r-sm)', marginBottom: 12, border: '1px solid var(--forest-line)' }}>
                  <div>
                    <span style={{ fontSize: 12, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--forest)' }}>{effectivePoints} points</span>
                    <span style={{ fontSize: 12, color: 'var(--forest)', marginLeft: 8 }}>−${pointsDiscount.toFixed(2)}</span>
                    {/* applyPoints() accepts whatever is typed and effectivePoints
                        silently clamps it to the cap, so asking for 100 points on
                        a small order quietly produced a smaller discount than
                        requested — discovered, if at all, at the moment of
                        paying. Say why instead. */}
                    {pointsApplied > effectivePoints && (
                      <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 3 }}>
                        {loyalty.maxRedeemPct < 100
                          ? `Points cover up to ${loyalty.maxRedeemPct}% of an order, so ${effectivePoints} of the ${pointsApplied} you entered were applied.`
                          : `Only ${effectivePoints} of the ${pointsApplied} you entered could be applied to this order.`}
                      </div>
                    )}
                  </div>
                  <button onClick={() => { setPointsApplied(0); setPointsInput(''); }} style={{ fontSize: 11, color: 'var(--ink-4)', background: 'none', border: 'none', cursor: 'pointer' }}>Remove</button>
                </div>
              ) : (
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>
                    Use points <span style={{ color: 'var(--ink-4)' }}>· {loyalty.balance} available (${(loyalty.balance * loyalty.redeemRate).toFixed(2)})</span>
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      value={pointsInput}
                      onChange={e => setPointsInput(e.target.value.replace(/[^0-9]/g, ''))}
                      onKeyDown={e => e.key === 'Enter' && applyPoints()}
                      /* Short, because the field is now narrow enough on a
                         phone that "Points to use" visibly clips. The label
                         directly above already says "Use points · N available". */
                      placeholder="Points"
                      inputMode="numeric"
                      /* minWidth 0: an <input> defaults to size=20, so its
                         min-content width is ~20 characters — and `flex: 1`
                         alone will NOT shrink it, because a flex item's
                         min-width is auto. That is what pushed Apply off the
                         right edge of the phone once a signed-in customer had
                         a points row of input + Max + Apply. */
                      style={{ flex: 1, minWidth: 0, padding: '9px 12px', fontFamily: 'var(--mono)', fontSize: 13, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--card)', color: 'var(--ink)', outline: 'none' }}
                    />
                    <button className="btn btn-ghost btn-sm" onClick={() => { setPointsInput(String(maxRedeemablePoints)); setPointsApplied(maxRedeemablePoints); setPointsError(''); }} disabled={maxRedeemablePoints <= 0} style={{ flexShrink: 0, fontSize: 13 }}>Max</button>
                    <button className="btn btn-ghost btn-sm" onClick={applyPoints} disabled={!pointsInput.trim()} style={{ flexShrink: 0, fontSize: 13 }}>Apply</button>
                  </div>
                  {pointsError
                    ? <p style={{ fontSize: 12, color: 'var(--warn)', marginTop: 4 }}>{pointsError}</p>
                    : (loyalty.minRedeem > 0 || loyalty.maxRedeemPct < 100) && (
                      <p style={{ fontSize: 11.5, color: 'var(--ink-4)', marginTop: 4 }}>
                        {loyalty.minRedeem > 0 && `Minimum ${loyalty.minRedeem} points per order. `}
                        {/* The balance shown above is the whole balance; the cap
                            is what limits how much of it this order can take. */}
                        {loyalty.maxRedeemPct < 100 &&
                          `Points cover up to ${loyalty.maxRedeemPct}% of an order — ${maxRedeemablePoints} usable here.`}
                      </p>
                    )}
                </div>
              )
            )}

            {/* Referral code — credits the friend who referred you once this
                order is paid. Prefilled from a ?ref= link when present.
                Hidden with the rest of the loyalty program: a field offering a
                reward that cannot be paid is worse than no field. */}
            {programOn && (
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Referral code <span style={{ color: 'var(--ink-4)' }}>· optional</span></label>
              <input
                value={referralCode}
                onChange={e => setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="Friend's code"
                style={{ width: '100%', padding: '9px 12px', fontFamily: 'var(--mono)', fontSize: 13, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--card)', color: 'var(--ink)', outline: 'none', textTransform: 'uppercase' }}
              />
            </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 8 }}>
              <span style={{ color: 'var(--ink-3)' }}>Subtotal</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            {step === 'checkout' ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 8 }}>
                <span style={{ color: 'var(--ink-3)' }}>{selectedRate ? `Shipping (${selectedRate.carrier} · ${selectedRate.service})` : 'Shipping (Canada)'}</span>
                <span>${shipping.toFixed(2)}</span>
              </div>
            ) : (
              /* Same treatment as tax: no number until we can quote a real one. */
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 8 }}>
                <span style={{ color: 'var(--ink-3)' }}>Shipping</span>
                <span style={{ color: 'var(--ink-4)' }}>Calculated at checkout</span>
              </div>
            )}
            {step === 'checkout' ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 8 }}>
                <span style={{ color: 'var(--ink-3)' }}>Tax ({form.province} · {taxInfo.label})</span>
                <span>${tax.toFixed(2)}</span>
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 8 }}>
                <span style={{ color: 'var(--ink-3)' }}>Tax</span>
                <span style={{ color: 'var(--ink-4)' }}>Calculated at checkout</span>
              </div>
            )}
            {discount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 8, color: 'var(--forest)' }}>
                <span>Discount ({promoApplied?.code})</span>
                <span>−${discount.toFixed(2)}</span>
              </div>
            )}
            {pointsDiscount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 8, color: 'var(--forest)' }}>
                <span>Points ({effectivePoints})</span>
                <span>−${pointsDiscount.toFixed(2)}</span>
              </div>
            )}
            <hr className="rule" style={{ marginBottom: 14, marginTop: 6 }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 18 }}>
              {/* Naming it plain "Total" in the cart would be a promise, since
                  shipping and tax are both still to come. */}
              <span>{step === 'checkout' ? 'Total' : 'Total before shipping & tax'}</span>
              <span className="display">${total.toFixed(2)} CAD</span>
            </div>
            {/* Store rating, cart step only — read from the same set /reviews
                shows (see storeRating.ts); renders nothing until it loads. */}
            {step === 'cart' && <CartRating />}
            {pointsToEarn > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 12.5, color: 'var(--forest)', fontWeight: 600 }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                <span>You&apos;ll earn {pointsToEarn} point{pointsToEarn === 1 ? '' : 's'} on this order</span>
              </div>
            )}
            <p style={{ fontSize: 11.5, color: 'var(--ink-4)', marginTop: 12, lineHeight: 1.55 }}>
              By ordering you confirm these materials are for research use only and legal to possess where you are.
            </p>
          </div>

          {/* Mobile-only: on phones the summary stacks below the cart, so the
              checkout CTA is repeated here to sit beneath it (the one in the
              left column is hidden on mobile). */}
          {step === 'cart' && (
            <button className="btn btn-primary continue-cta-mobile" onClick={() => setStep('checkout')} style={{ width: '100%' }}>
              Continue to checkout →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * A labelled checkout input.
 *
 * 🔴 **`autoComplete` is the point of this component's signature.** Without it
 * no browser will autofill a checkout field reliably — the tokens below are the
 * WHATWG names browsers actually match on, and guessing from `name` or the
 * placeholder does not work. On a checkout that is ~99% mobile, that is the
 * difference between one tap and typing an address on a phone, which is exactly
 * where carts get abandoned.
 *
 * `id`/`htmlFor` as well, even though the input is nested inside its `<label>`
 * and so already implicitly associated. Explicit association is what password
 * managers and autofill heuristics look for, `aria-describedby` needs a real id
 * to point at, and DevTools' audit flags the implicit form regardless.
 */
function FormField({
  label, value, onChange, placeholder, type = 'text', required, error, hint,
  autoComplete, inputMode, name, multiline, maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
  error?: string;
  /** Why the field is being asked for. Replaced by `error` when there is one. */
  hint?: string;
  /** A WHATWG autofill token — 'name', 'email', 'tel', 'postal-code', … */
  autoComplete?: string;
  /** Brings up the right phone keyboard: 'tel' for phone, 'numeric' for digits. */
  inputMode?: 'text' | 'tel' | 'numeric' | 'email';
  name?: string;
  /** Renders a <textarea>. Same label, hint, error and a11y wiring as an input
   *  — a second component would be a second place the aria-describedby dance
   *  has to stay correct. */
  multiline?: boolean;
  maxLength?: number;
}) {
  const fieldId = useId();
  const msgId = `${fieldId}-msg`;
  return (
    <div>
      <label htmlFor={fieldId} style={{ display: 'block' }}>
        <span style={{ fontSize: 12.5, color: error ? 'var(--warn)' : 'var(--ink-3)', display: 'block', marginBottom: 5 }}>
          {label}{required && <span style={{ color: 'var(--warn)', marginLeft: 2 }}>*</span>}
        </span>
        {/* 🔴 The a11y attributes are written out on BOTH elements rather than
            spread from a shared object. Verbose on purpose: checkoutFields.test.ts
            greps for `id={fieldId}` and `aria-describedby={error || hint ? msgId
            : undefined}` at the tag, and it is right to — that test exists
            because this wiring is invisible when it breaks, and hiding it inside
            a spread makes it un-greppable while looking tidier. A dangling
            aria-describedby is worse than none: the field claims a description
            that is not there. */}
        {multiline ? (
          <textarea
            id={fieldId}
            name={name}
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder={placeholder}
            required={required}
            rows={3}
            maxLength={maxLength}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || hint ? msgId : undefined}
            style={{
              width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5,
              border: `1px solid ${error ? 'var(--warn)' : 'var(--line)'}`,
              borderRadius: 'var(--r-sm)', background: 'var(--card)',
              color: 'var(--ink)', outline: 'none',
              resize: 'vertical', minHeight: 72, lineHeight: 1.5,
            }}
            onFocus={e => (e.target.style.borderColor = error ? 'var(--warn)' : 'var(--forest)')}
            onBlur={e => (e.target.style.borderColor = error ? 'var(--warn)' : 'var(--line)')}
          />
        ) : (
          <input
            id={fieldId}
            name={name}
            type={type}
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder={placeholder}
            autoComplete={autoComplete}
            inputMode={inputMode}
            required={required}
            maxLength={maxLength}
            // Announces the field as invalid rather than relying on a colour, and
            // points a screen reader at the message that says why.
            aria-invalid={error ? true : undefined}
            aria-describedby={error || hint ? msgId : undefined}
            style={{
              width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14.5,
              border: `1px solid ${error ? 'var(--warn)' : 'var(--line)'}`,
              borderRadius: 'var(--r-sm)', background: 'var(--card)',
              color: 'var(--ink)', outline: 'none',
            }}
            onFocus={e => (e.target.style.borderColor = error ? 'var(--warn)' : 'var(--forest)')}
            onBlur={e => (e.target.style.borderColor = error ? 'var(--warn)' : 'var(--line)')}
          />
        )}
      </label>
      {/* One slot for both, so a hint never sits under an error contradicting
          it, and the field never changes height when one replaces the other. */}
      {(error || hint) && (
        <p id={msgId} style={{ fontSize: 12, color: error ? 'var(--warn)' : 'var(--ink-4)', marginTop: 4 }}>{error || hint}</p>
      )}
    </div>
  );
}
