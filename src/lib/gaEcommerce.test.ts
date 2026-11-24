import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS, packPrice } from './products';
import { gaItem, gaItems, gaValue, gaPaymentType, ecommerce } from './gaEcommerce';
import {
  gaClientIdFromCookie, gaSessionIdFromCookie, gaSessionCookieName, fallbackClientId,
  buildPurchaseBody, buildRefundBody, gaEventFor,
} from './gaPurchase';
import { gaSnippet, gaLoadsInThisBuild, GA_EXCLUDED_PATH } from './analytics';

// GA4 ecommerce, Andrew's brief 2026-10-20: no sale had reached GA4 since the
// cutover. Browser funnel in gaEcommerce.ts; `purchase` server-side in
// gaPurchase.ts, on the transition to PAID.

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const noComments = (s: string) =>
  s.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const tablet = PRODUCTS.find(p => p.cat !== 'powder')!;
const powder = PRODUCTS.find(p => p.cat === 'powder' && p.unit)!;

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('item shape', () => {
  it('is one cart LINE: pack price × packs, so it reconciles to the subtotal', () => {
    const i = gaItem(tablet, 10, 3);
    expect(i.item_id).toBe(tablet.id);
    expect(i.price).toBe(Math.round(packPrice(tablet, 10) * 100) / 100);
    expect(i.quantity).toBe(3);
    expect(i.item_variant).toBe('10-pack');
    expect(i.item_category).toBe('Tablets');
    expect(gaValue([i])).toBe(Math.round(packPrice(tablet, 10) * 3 * 100) / 100);
  });

  it('🔴 a powder is in GRAMS and its own category — never "10-pack"', () => {
    const i = gaItem(powder, 10, 1);
    expect(i.item_category).toBe('Powder');
    expect(i.item_variant).toBe('1 g');
    expect(i).not.toHaveProperty('item_category2');
  });

  it('drops a line the catalogue cannot price rather than sending it at $0', () => {
    expect(gaItems([{ id: 'nope', qty: 1 }, { id: tablet.id, qty: 2, pack: 1 }], PRODUCTS)).toHaveLength(1);
  });

  it('names the three methods as the brief asks', () => {
    expect(gaPaymentType('card')).toBe('card');
    expect(gaPaymentType('etransfer')).toBe('interac_etransfer');
    expect(gaPaymentType('crypto')).toBe('crypto');
  });
});

describe('sending', () => {
  it('🔴 queues until gtag exists — mount effects run before the afterInteractive bootstrap', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {});
    ecommerce.viewItem(tablet, 1);
    const ga = vi.fn();
    vi.stubGlobal('gtag', ga);
    vi.advanceTimersByTime(300);
    expect(ga).toHaveBeenCalledWith('event', 'view_item', expect.objectContaining({ currency: 'CAD', items: expect.any(Array) }));
  });

  it('never throws when gtag does', () => {
    vi.stubGlobal('gtag', () => { throw new Error('boom'); });
    expect(() => ecommerce.addToCart(tablet, 1, 1)).not.toThrow();
  });
});

describe('🔴 purchase is NEVER fired from the browser', () => {
  // Nothing is charged at checkout here (card goes to Square's hosted page), so
  // a browser purchase would count every abandoned Square tab as revenue.
  it('the client module has no purchase event', () => {
    expect(noComments(read('src/lib/gaEcommerce.ts'))).not.toMatch(/['"]purchase['"]/);
  });
  it('the cart page sends no purchase to gtag', () => {
    const cart = noComments(read('src/app/cart/page.tsx'));
    expect(cart).not.toMatch(/gtag\(|sendGa\(\s*['"]purchase/);
    expect(cart).not.toMatch(/gaPurchase/);
  });
  it('the cart page fires the funnel events', () => {
    const cart = noComments(read('src/app/cart/page.tsx'));
    for (const e of ['viewCart', 'beginCheckout', 'addShippingInfo', 'addPaymentInfo', 'removeFromCart', 'addToCart'])
      expect(cart).toMatch(new RegExp(`ecommerce\\.${e}\\(`));
    expect(cart).not.toMatch(/onClick=\{\(\) => removeItem\(/);
    expect(cart).not.toMatch(/onClick=\{\(\) => setQty\(/);
  });
  it('the product page and shop fire view_item / add_to_cart / view_item_list', () => {
    const pdp = noComments(read('src/app/product/[id]/page.tsx'));
    expect(pdp).toMatch(/ecommerce\.viewItem\(/);
    expect(pdp.match(/ecommerce\.addToCart\(/g)).toHaveLength(2);
    expect(noComments(read('src/app/shop/page.tsx'))).toMatch(/ecommerce\.viewItemList\(/);
  });
});

describe('server-side purchase', () => {
  const order = {
    order_number: 'ORD-TEST1', total: '123.45', tax: 13.2, shipping: 18.85,
    discount_code: 'SAVE10', payment_method: 'etransfer',
    address: { province: 'on', city: 'Toronto', street: '1 Main St', phone: '4165550134' },
    items: [{ id: tablet.id, qty: 2, pack: 10 }],
    created_at: '2026-10-20T18:00:00Z',
    email: 'buyer@example.com', name: 'Real Person',
    ga_client_id: '111.222', ga_session_id: '1697000000',
  };

  it('carries what the brief asks, in CAD, with the order number as transaction_id', () => {
    const b = buildPurchaseBody(order, PRODUCTS);
    const p = b.events[0].params;
    expect(b.client_id).toBe('111.222');
    expect(b.events[0].name).toBe('purchase');
    expect(p).toMatchObject({
      transaction_id: 'ORD-TEST1', currency: 'CAD', value: 123.45, tax: 13.2, shipping: 18.85,
      coupon: 'SAVE10', payment_type: 'interac_etransfer', shipping_province: 'ON',
      shipping_city: 'Toronto', session_id: '1697000000',
    });
    expect(p.items).toHaveLength(1);
  });

  it('🔴 carries NO personal data', () => {
    const s = JSON.stringify(buildPurchaseBody(order, PRODUCTS));
    for (const pii of ['buyer@example.com', 'Real Person', '1 Main St', '4165550134']) expect(s).not.toContain(pii);
  });

  it('a stand-in client id is STABLE per order, so its refund joins it', () => {
    const bare = { ...order, ga_client_id: null, ga_session_id: null };
    expect(buildPurchaseBody(bare, PRODUCTS).client_id).toBe(buildRefundBody(bare).client_id);
    expect(fallbackClientId('ORD-A', order.created_at)).toMatch(/^\d+\.\d+$/);
    expect(fallbackClientId('ORD-A', order.created_at)).not.toBe(fallbackClientId('ORD-B', order.created_at));
  });

  it('keeps a retired product by id rather than dropping the line', () => {
    const p = buildPurchaseBody({ ...order, items: [{ id: 'gone-99', qty: 1 }] }, PRODUCTS).events[0].params;
    expect(p.items).toEqual([{ item_id: 'gone-99', item_name: 'gone-99', quantity: 1 }]);
  });

  it('reads both _ga session cookie formats', () => {
    expect(gaClientIdFromCookie('GA1.1.1234567890.1697000000')).toBe('1234567890.1697000000');
    expect(gaClientIdFromCookie('junk')).toBeNull();
    expect(gaSessionIdFromCookie('GS1.1.1697000000.5.1.1697000500.0.0.0')).toBe('1697000000');
    expect(gaSessionIdFromCookie('GS2.1.s1697000000$o5$g1$t1697000500$j0$l0$h0')).toBe('1697000000');
    expect(gaSessionCookieName('G-N9K8L94B93')).toBe('_ga_N9K8L94B93');
  });
});

describe('🔴 only on a TRANSITION', () => {
  it('into paid is a purchase; re-saving paid is nothing', () => {
    expect(gaEventFor({ payment_status: 'pending' }, { payment_status: 'paid' })).toBe('purchase');
    expect(gaEventFor({ payment_status: 'paid' }, { payment_status: 'paid' })).toBeNull();
    expect(gaEventFor({ payment_status: 'paid' }, { fulfillment_status: 'fulfilled' })).toBeNull();
  });
  it('out of paid is a refund — refunded, "Not paid", or cancelled', () => {
    expect(gaEventFor({ payment_status: 'paid' }, { payment_status: 'refunded' })).toBe('refund');
    expect(gaEventFor({ payment_status: 'paid' }, { payment_status: 'pending' })).toBe('refund');
    expect(gaEventFor({ payment_status: 'paid' }, { fulfillment_status: 'cancelled' })).toBe('refund');
  });
  it('cancelling an order that was never paid sends nothing', () => {
    expect(gaEventFor({ payment_status: 'pending' }, { fulfillment_status: 'cancelled' })).toBeNull();
  });
  it('the orders PATCH sends it, and reads the ids off cookies — never the body', () => {
    const route = noComments(read('src/app/api/orders/route.ts'));
    expect(route).toMatch(/gaEventFor\(prev,/);
    // ⚠️ REWRITTEN in the change that moved the paid transition into
    // `applyPaidOrder`, so a card charged at checkout does the same three
    // things. The PURCHASE send lives there now; the REFUND send stays here,
    // because leaving paid is not a paid transition. The property — a purchase
    // is sent, and only on a real transition — is unchanged and still checked,
    // one level down.
    expect(route).toMatch(/applyPaidOrder\(/);
    expect(route).not.toMatch(/sendGaPurchase\(/);
    expect(route).toMatch(/sendGaRefund\(/);
    // ⚠️ NOT `noComments` here. Its first pattern strips JSX `{/* … */}`
    // blocks, and `\s*` matches newlines — so against a plain .ts file whose
    // first object-type member carries a `/** … */` doc comment it matches
    // from that `{` all the way to the next `*/ }`, swallowing 5 KB of real
    // code and silently passing every absence check. Measured: 6,698 bytes
    // down to 1,762. A stripper for JSX must not be pointed at a lib file.
    const paid = read('src/lib/orderPaid.ts')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(paid).toMatch(/sendGaPurchase\(/);
    // 🔴 Still behind the transition gate. Without it, re-saving a paid order
    // counts the revenue again — and `sendGaPurchase` will happily send twice.
    expect(paid).toMatch(/gaEventFor\([\s\S]{0,40}?\)\s*===\s*'purchase'/);
    expect(route).toMatch(/req\.cookies\.get\('_ga'\)/);
    expect(route).not.toMatch(/body\.ga_client_id|body\.ga_session_id/);
    // ⚠️ Never in the INSERT: an unapplied migration would 500 every checkout.
    const insert = route.slice(route.indexOf(".from('orders').insert("), route.indexOf('}).select().single();'));
    expect(insert).not.toMatch(/ga_client_id/);
  });
  it('is inert without GA4_API_SECRET, and never fails the request', () => {
    const src = noComments(read('src/lib/gaPurchase.ts'));
    expect(src).toMatch(/if \(!id \|\| !secret \|\| !orderNumber\) return false;/);
    expect(src).toMatch(/AbortSignal\.timeout\(MP_TIMEOUT_MS\)/);
    expect(src).not.toMatch(/api_secret=\$\{process|GA4_API_SECRET\s*=\s*['"]/);
  });
});

describe('🔴 GA stays off previews, other hosts and /admin', () => {
  type Win = Record<string, unknown>;
  const run = (hostname: string, pathname: string, search = '') => {
    const calls: unknown[][] = [];
    const w: Win = {};
    const body = gaSnippet('G-N9K8L94B93').replace('window.dataLayer=window.dataLayer||[];', '');
    new Function('window', 'location', 'dataLayer', body)(w, { hostname, pathname, search }, {
      push: (a: IArguments) => calls.push(Array.from(a)),
    });
    return { config: calls.find(c => c[0] === 'config'), disabled: w['ga-disable-G-N9K8L94B93'] };
  };

  it('configures on the apex and on www', () => {
    expect(run('7ohyea.ca', '/shop').config).toBeTruthy();
    expect(run('www.7ohyea.ca', '/').config).toBeTruthy();
  });
  it('does NOT configure on vercel.app, localhost, /admin or /api', () => {
    for (const [h, p] of [['7ohyea.vercel.app', '/'], ['localhost', '/'], ['7ohyea.ca', '/admin'], ['7ohyea.ca', '/admin/dev'], ['7ohyea.ca', '/api/x']]) {
      const r = run(h, p);
      expect(r.config).toBeUndefined();
      expect(r.disabled).toBe(true);
    }
  });
  it('?debug_mode=true is the one way in, and it flags DebugView', () => {
    expect(run('7ohyea.vercel.app', '/', '?debug_mode=true').config).toEqual(['config', 'G-N9K8L94B93', { debug_mode: true }]);
    expect(run('7ohyea.ca', '/admin', '?debug_mode=true').config).toBeUndefined();
  });
  it('a preview BUILD renders no tag; production and a non-Vercel build do', () => {
    expect(gaLoadsInThisBuild({ VERCEL_ENV: 'production' })).toBe(true);
    expect(gaLoadsInThisBuild({ VERCEL_ENV: 'preview' })).toBe(false);
    expect(gaLoadsInThisBuild({ VERCEL_ENV: 'preview', GA_ALLOW_PREVIEW: '1' })).toBe(true);
    // 🔴 Unset is allowed: one Vercel checkbox must not silently remove GA from the live site.
    expect(gaLoadsInThisBuild({})).toBe(true);
  });
  it('client navigation into /admin is switched off too', () => {
    expect(GA_EXCLUDED_PATH.test('/admin')).toBe(true);
    expect(GA_EXCLUDED_PATH.test('/administer')).toBe(false);
    expect(noComments(read('src/components/GoogleAnalytics.tsx'))).toMatch(/<GaRouteGuard id=\{id\} \/>/);
    expect(noComments(read('src/components/GoogleAnalytics.tsx'))).toMatch(/if \(!gaLoadsInThisBuild\(\)\) return null;/);
  });
});
