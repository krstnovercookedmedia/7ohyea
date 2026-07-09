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
