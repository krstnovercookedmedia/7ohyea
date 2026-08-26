import { SupabaseClient } from '@supabase/supabase-js';
import { packPrice } from './products';
import type { Product } from './products';
import { validateDiscount } from './coupons';
import { resolveUserId, quoteRedemption } from './loyalty';
import { calcTax } from './tax';
import { validateShipping, qualifiesForFreeShipping } from './shipping';
import type { OrderLine } from './stock';

// The checkout pricing pipeline, lifted out of the /api/orders route.
//
// This is the most consequential code in the project — it decides what a
// customer is charged — and it was previously inline in a 350-line handler
// alongside stock, inserts, two emails and attribution. Extracting it means the
// whole computation can be tested end to end with injected dependencies, rather
// than only its individual pieces.
//
// The ordering here is deliberate and load-bearing:
//   subtotal (from the real catalogue, never the client)
//   → shipping (re-quoted, client's number only accepted if it matches a rate,
//               then waived entirely at or above FREE_SHIPPING_MIN)
//   → discount (re-validated against the DB)
//   → points  (capped to the real balance and the remaining subtotal)
//   → tax     (computed last, on the discounted goods plus shipping)
// Tax must come last or the customer is taxed on money they didn't spend.

export interface CheckoutRequest {
  items?: OrderLine[];
  address?: { province?: string; street?: string; city?: string; postal?: string };
  /** Shipping amount the browser claims; only honoured if it matches a real rate. */
  shipping?: unknown;
  /** Carrier + service the shopper picked, e.g. "Canada Post · Expedited Parcel". A
   *  hint for disambiguating equally-priced rates — never trusted for the price. */
  shipping_method?: unknown;
  discount_code?: string;
  /** Supabase access token, if the shopper is signed in. */
  token?: string;
  points_redeem?: unknown;
  referral_code?: unknown;
  payment_method?: unknown;
}

export type PaymentMethod = 'card' | 'etransfer' | 'crypto';

export interface DiscountRow {
  id?: string; code?: string; type?: string; value?: number; savings: number;
}

export interface Quote {
  subtotal: number;
  shipping: number;
  /** The matched rate's "Carrier · Service", so the admin knows what was sold. */
  shippingMethod?: string;
  discount: DiscountRow | null;
  discountAmount: number;
  pointsRedeemed: number;
  pointsDiscount: number;
  taxAmount: number;
  total: number;
  itemCount: number;
  paymentMethod: PaymentMethod;
  referralCode: string;
  loyaltyUserId: string | null;
}

export type PriceResult =
  | { ok: true; quote: Quote }
  | { ok: false; error: string };

const METHODS: PaymentMethod[] = ['card', 'etransfer', 'crypto'];

/**
 * Price an order from the authoritative catalogue.
 *
 * `catalog` is injected rather than fetched so the caller controls the read (and
 * so tests don't need a database). Returns an error result — not a throw — when
 * a line references a product that doesn't exist, since that's a client mistake
 * worth a 400 rather than a 500.
 */
export async function priceOrder(
  sb: SupabaseClient,
  input: CheckoutRequest,
  catalog: Product[],
): Promise<PriceResult> {
  const items = input.items ?? [];

  // Subtotal from the catalogue's own prices — the client's numbers are never
  // read. packPrice applies the bulk tier for the chosen pack size.
  let subtotal = 0;
  for (const { id, qty, pack = 1 } of items) {
    const p = catalog.find(x => x.id === id);
    if (!p) return { ok: false, error: `Product not found: ${id}` };
    subtotal += packPrice(p, pack) * qty;
  }

  const itemCount = items.reduce((s, i) => s + (Number(i.qty) || 1), 0);
  // The label was being computed and thrown away, so nothing recorded WHICH
  // service the customer picked and paid for — the admin had to guess at ship
  // time. The client's choice is passed in only to disambiguate equally-priced
  // services; the amount is still re-quoted server-side and the returned label
  // comes from the matched rate, never from the client.
  const { amount: quotedShipping, label: shippingMethod } = await validateShipping(
    Number(input.shipping) || 0,
    typeof input.shipping_method === 'string' ? input.shipping_method : undefined,
    input.address ?? {},
    itemCount,
  );

  // Free above the threshold. Applied here, after the quote, rather than inside
  // validateShipping: that function answers "is the number the browser sent a
  // real rate", and it treats 0 as a tampered claim and returns the flat rate by
  // design — so a client can't get free shipping by asking for it. This is the
  // server deciding, from the subtotal it computed off its own catalogue.
  //
  // `shippingMethod` is kept either way. Above the threshold the customer still
  // chose a service and the warehouse still has to ship by it; losing the label
  // because the postage was free would leave the admin guessing at ship time,
  // which is the bug that put it in the quote in the first place.
  const freeShipping = qualifiesForFreeShipping(subtotal);
  const shipping = freeShipping ? 0 : quotedShipping;

  const discountResult = input.discount_code
    ? await validateDiscount(sb, input.discount_code, subtotal, input.token)
    : null;
  const discount = discountResult?.valid ? discountResult : null;
  const discountAmount = discount?.savings || 0;

  // Account holders only. Points are quoted here but NOT deducted — that happens
  // when the order is marked paid, so an abandoned order doesn't burn a balance.
  const loyaltyUserId = await resolveUserId(sb, input.token);
  const loyaltyQuote = await quoteRedemption(
    sb, loyaltyUserId, Number(input.points_redeem) || 0, Math.max(0, subtotal - discountAmount),
  );
  const pointsDiscount = loyaltyQuote.discount;

  // Stored now, validated when the order is paid — a code that never resolves
  // simply never pays out.
  const referralCode = typeof input.referral_code === 'string'
    ? input.referral_code.trim().slice(0, 32)
    : '';

  const taxAmount = calcTax(
    Math.max(0, subtotal - discountAmount - pointsDiscount) + shipping,
    input.address?.province,
  ).amount;

  const total = subtotal + shipping - discountAmount - pointsDiscount + taxAmount;

  const paymentMethod: PaymentMethod =
    METHODS.includes(input.payment_method as PaymentMethod)
      ? input.payment_method as PaymentMethod
      : 'etransfer';

  return {
    ok: true,
    quote: {
      subtotal,
      shipping,
      shippingMethod,
      discount,
      discountAmount,
      pointsRedeemed: loyaltyQuote.points,
      pointsDiscount,
      taxAmount,
      total,
      itemCount,
      paymentMethod,
      referralCode,
      loyaltyUserId,
    },
  };
}
