import { gaMeasurementId } from './analytics';
import { gaItem, gaPaymentType, type GaItem } from './gaEcommerce';
import type { Product } from './products';
import { reportError } from './report';

/**
 * GA4 `purchase` and `refund`, sent SERVER-SIDE through the Measurement
 * Protocol at the moment an order is marked PAID (or un-paid) in /admin.
 *
 * 🔴 **This is the ONLY place a purchase is counted, for all three methods.**
 * Nothing is charged at checkout here — card goes out to Square's hosted page,
 * e-Transfer and crypto are sent by hand — so the order sits `pending` until
 * somebody marks it paid, and that transition is the sale. See the header of
 * `gaEcommerce.ts` for why the browser never fires one.
 *
 * 🔑 Server-side is also what makes the count trustworthy: an ad blocker can
 * stop the browser tag, and roughly 40% of this store's visitors never reach
 * GA4 at all. It cannot stop a request from our own server.
 *
 * ⚠️ **INERT until `GA4_API_SECRET` is set** (GA4 → Admin → Data streams →
 * 7ohyea → Measurement Protocol API secrets) — and `NEXT_PUBLIC_GA_ID` must
 * hold the measurement id, which it already does. Unset, nothing is sent and
 * nothing is reported: the ordinary state of a deployment without it.
 *
 * ⚠️ **Never throws, and never fails the PATCH.** The order is already marked
 * paid; analytics failing must not make that look like it did not happen.
 * Bounded by `MP_TIMEOUT_MS` because it is awaited (a floating promise in a
 * serverless function can be killed when the response returns).
 *
 * ⚠️ **No personal data.** Province and city, as the brief asks — never a
 * name, email, phone or street.
 */

const MP_URL = 'https://www.google-analytics.com/mp/collect';
const MP_TIMEOUT_MS = 3000;

/** `_ga` = `GA1.1.1234567890.1697000000` → `1234567890.1697000000`. */
export function gaClientIdFromCookie(raw: string | null | undefined): string | null {
  const m = /^GA\d\.\d+\.(\d+\.\d+)$/.exec(String(raw || '').trim());
  return m ? m[1] : null;
}

/**
 * The session id from the `_ga_<suffix>` cookie. Two formats are live:
 * `GS1.1.1697000000.5.1.…` (older) and `GS2.1.s1697000000$o5$g1…` (current).
 * Reading only one would silently lose attribution the day Google moved.
 */
export function gaSessionIdFromCookie(raw: string | null | undefined): string | null {
  const v = String(raw || '').trim();
  const gs2 = /^GS2\.\d+\.s(\d+)/.exec(v);
  if (gs2) return gs2[1];
  const gs1 = /^GS1\.\d+\.(\d+)\./.exec(v);
  return gs1 ? gs1[1] : null;
}

/** The cookie name gtag uses for a measurement id: `G-ABC123` → `_ga_ABC123`. */
export function gaSessionCookieName(measurementId: string): string {
  return `_ga_${measurementId.replace(/^G-/, '')}`;
}

/**
 * A stand-in client id when the order carries none (an ad-blocked visitor, or
 * `2026_10_order_ga_ids.sql` not applied). GA requires one. DERIVED from the
 * order so a purchase and its later refund share it — a random one would make
 * them two strangers. The cost of a stand-in is only attribution: the revenue
 * still counts, under "(not set)" / Direct.
 */
export function fallbackClientId(orderNumber: string, createdAt?: string | null): string {
  let h = 0;
  for (const ch of orderNumber) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const secs = Math.floor((createdAt ? Date.parse(createdAt) : Date.now()) / 1000) || 0;
  return `${h}.${secs}`;
}

export interface PaidOrder {
  order_number?: string | null;
  total?: number | string | null;
  tax?: number | string | null;
  shipping?: number | string | null;
  discount_code?: string | null;
  payment_method?: string | null;
  address?: { province?: string | null; city?: string | null } | null;
  items?: { id: string; qty: number; pack?: number | null }[] | null;
  created_at?: string | null;
  ga_client_id?: string | null;
  ga_session_id?: string | null;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

/**
 * Items for an order. A product the catalogue no longer carries (retired since)
 * keeps its line by id with no price, rather than vanishing — a purchase whose
 * items silently shrink no longer adds up to anything.
 */
export function orderGaItems(order: PaidOrder, catalog: Product[]): (GaItem | { item_id: string; item_name: string; quantity: number })[] {
  return (order.items || []).map(l => {
    const p = catalog.find(x => x.id === l.id);
    return p ? gaItem(p, l.pack, l.qty) : { item_id: l.id, item_name: l.id, quantity: l.qty > 0 ? l.qty : 1 };
  });
}

/** The whole Measurement Protocol body. Pure, so it is testable. */
export function buildPurchaseBody(order: PaidOrder, catalog: Product[]) {
  const orderNumber = String(order.order_number || '');
  const clientId = order.ga_client_id || fallbackClientId(orderNumber, order.created_at);
  const province = String(order.address?.province || '').trim().toUpperCase().slice(0, 2);
  const city = String(order.address?.city || '').trim().slice(0, 100);
  return {
    client_id: clientId,
    events: [{
      name: 'purchase',
      params: {
        transaction_id: orderNumber,
        currency: 'CAD',
        value: num(order.total),
        tax: num(order.tax),
        shipping: num(order.shipping),
        ...(order.discount_code ? { coupon: order.discount_code } : {}),
        payment_type: gaPaymentType(order.payment_method),
        ...(province ? { shipping_province: province } : {}),
        ...(city ? { shipping_city: city } : {}),
        items: orderGaItems(order, catalog),
        // Both are what attribute the purchase to the visit that produced it.
        // Without a session id GA files a server event as its own session.
        ...(order.ga_session_id ? { session_id: order.ga_session_id, engagement_time_msec: 1 } : {}),
      },
    }],
  };
}

/** A full refund. Same `client_id` as the purchase, or GA cannot join them. */
export function buildRefundBody(order: PaidOrder) {
  const orderNumber = String(order.order_number || '');
  return {
    client_id: order.ga_client_id || fallbackClientId(orderNumber, order.created_at),
    events: [{
      name: 'refund',
      params: { transaction_id: orderNumber, currency: 'CAD', value: num(order.total) },
    }],
  };
}

async function post(scope: string, orderNumber: string, body: unknown): Promise<boolean> {
  const id = gaMeasurementId();
  const secret = String(process.env.GA4_API_SECRET || '').trim();
  if (!id || !secret || !orderNumber) return false;
  try {
    const url = `${MP_URL}?measurement_id=${encodeURIComponent(id)}&api_secret=${encodeURIComponent(secret)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(MP_TIMEOUT_MS),
    });
    // ⚠️ The collect endpoint answers 2xx for almost everything, including a
    // malformed event — it does not validate. A non-2xx means the request
    // itself was refused (a wrong secret, an outage), which is worth a row.
    if (!res.ok) {
      void reportError(scope, `Measurement Protocol answered HTTP ${res.status}`, {
        detail: { order: orderNumber }, alert: false,
      });
      return false;
    }
    return true;
  } catch (e) {
    void reportError(scope, e, { detail: { order: orderNumber }, alert: false });
    return false;
  }
}

export function sendGaPurchase(order: PaidOrder, catalog: Product[]) {
  return post('ga4.purchase', String(order.order_number || ''), buildPurchaseBody(order, catalog));
}

export function sendGaRefund(order: PaidOrder) {
  return post('ga4.refund', String(order.order_number || ''), buildRefundBody(order));
}

/**
 * Which GA event a status change implies. Only on a TRANSITION: re-saving a
 * paid order must not count the sale twice.
 * - into `paid` → purchase
 * - out of `paid` (refunded, cancelled, or "Not paid" undoing a mistake) → refund
 */
export function gaEventFor(
  prev: { payment_status?: string | null; fulfillment_status?: string | null } | null,
  patch: { payment_status?: string | null; fulfillment_status?: string | null },
): 'purchase' | 'refund' | null {
  const was = prev?.payment_status === 'paid';
  const next = patch.payment_status ?? prev?.payment_status ?? null;
  const cancelling = patch.fulfillment_status === 'cancelled' && prev?.fulfillment_status !== 'cancelled';
  if (!was && next === 'paid') return 'purchase';
  if (was && (next !== 'paid' || cancelling)) return 'refund';
  return null;
}
