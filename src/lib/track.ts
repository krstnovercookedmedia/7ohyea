import { track as vercelTrack } from '@vercel/analytics';

/**
 * Thin wrapper around Vercel Analytics custom events.
 * Funnel: view_product → add_to_cart → begin_checkout → purchase
 * Safe to call anywhere — never throws if analytics is unavailable.
 */
type Props = Record<string, string | number | boolean | null>;

export function track(event: string, props?: Props) {
  try {
    vercelTrack(event, props);
  } catch {
    /* analytics unavailable (e.g. ad-blocker, SSR) — ignore */
  }
}

export const funnel = {
  addToCart: (id: string, name: string, price: number, qty: number) =>
    track('add_to_cart', { product_id: id, product_name: name, price, qty }),

  beginCheckout: (itemCount: number, total: number, method: string, source?: string) =>
    track('begin_checkout', { item_count: itemCount, total, payment_method: method, ...(source ? { source } : {}) }),

  purchase: (orderNumber: string, total: number) =>
    track('purchase', { order_number: orderNumber, total }),
};

/**
 * Send one event to Google Analytics 4, if GA4 is on this page.
 *
 * `gtag` exists only when `GoogleAnalytics` rendered its snippet, i.e. only
 * when `NEXT_PUBLIC_GA_ID` holds a valid GA4 id — so on a build without one,
 * or behind an ad-blocker, this is a no-op rather than a thrown ReferenceError
 * inside somebody's form submit.
 *
 * ⚠️ Deliberately NOT wired into `track()` above. The funnel events there
 * (`add_to_cart`, `purchase`) are GA4's own RESERVED ecommerce names, and GA4
 * expects them with `currency`, `value` and an `items[]` array — sent in this
 * file's flat shape they would land as purchases worth nothing and fill the
 * Monetization reports with zeros. That is the separate "GA4 ecommerce fix";
 * until it is done properly, only events with names of our own go to GA4.
 */
type GaParams = Record<string, string | number | boolean>;

export function gaEvent(name: string, params?: GaParams) {
  try {
    const g = (globalThis as { gtag?: (...a: unknown[]) => void }).gtag;
    if (typeof g === 'function') g('event', name, params ?? {});
  } catch {
    /* never let analytics break the action it is counting */
  }
}

/**
 * Signups, to BOTH analytics tools.
 *
 * 🔑 GA4 is the one that matters here: mark `newsletter_signup` (and
 * `restock_alert_signup`) as a KEY EVENT in GA4 → Admin → Events, and GA4 can
 * then say which channel produces subscribers. That marking is a setting in
 * Google's dashboard; no code can do it. ⚠️ GA only lists an event there after
 * it has fired once, so sign up once yourself first.
 *
 * `placement` says WHICH form — the footer and the popup are very different
 * asks, and one undifferentiated count could not tell you which to keep.
 * Custom event names, never GA4's recommended `sign_up`: that one means
 * "created an account" in GA4's own reports, which is a different thing here.
 */
export type SignupPlacement =
  | 'home' | 'shop' | 'product' | 'cart' | 'blog' | 'footer'
  | 'popup' | 'checkout' | 'thank_you';

export const signups = {
  newsletter: (placement: SignupPlacement) => {
    track('newsletter_signup', { placement });
    gaEvent('newsletter_signup', { placement });
  },
  restockAlert: (productId: string) => {
    track('restock_alert_signup', { product_id: productId });
    gaEvent('restock_alert_signup', { product_id: productId });
  },
};
