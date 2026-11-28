import { SupabaseClient } from '@supabase/supabase-js';
import { packPrice, packTierLabel } from './products';
import { packSoldOut } from './packStock';
import type { Product } from './products';
import { validateDiscount } from './coupons';
import { couponAddressRefusal } from './couponAddress';
import { welcomeCodeRefusal } from './welcomeOffer';
import { resolveUserId, quoteRedemption } from './loyalty';
import { calcTax } from './tax';
import { validateShipping } from './shipping';
import type { WeighedItem } from './parcelWeight';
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
//               and charged on every order — there is no free threshold)
//   → discount (re-validated against the DB)
//   → points  (capped to the real balance and the remaining subtotal)
//   → tax     (computed last, on the discounted goods plus shipping)
// Tax must come last or the customer is taxed on money they didn't spend.

export interface CheckoutRequest {
  items?: OrderLine[];
  address?: { province?: string; street?: string; city?: string; postal?: string; unit?: string };
  /** Shipping amount the browser claims; only honoured if it matches a real rate. */
  shipping?: unknown;
  /** Carrier + service the shopper picked, e.g. "Canada Post · Expedited Parcel". A
   *  hint for disambiguating equally-priced rates — never trusted for the price. */
  shipping_method?: unknown;
  /** The signed quote from `/api/shipping-rates`; opaque until `verifyQuote`. */
  quote_token?: unknown;
  discount_code?: string;
  /** The customer's email — read only to check a first-order welcome code is
   *  being used by the address it was sent to. */
  email?: string;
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
  /**
   * The order number, for the `shipping.*` rows only — it identifies WHICH
   * order a flat-rate charge or a carrier re-price belongs to. Nothing about
   * the price depends on it, and it is deliberately not read from `input`:
   * the number is minted server-side in `/api/orders` before this runs.
   */
  orderNumber?: string,
): Promise<PriceResult> {
  const items = input.items ?? [];

  // Subtotal from the catalogue's own prices — the client's numbers are never
  // read. packPrice applies the bulk tier for the chosen pack size.
  let subtotal = 0;
  const pricedLines: { id: string; amount: number; onSale: boolean }[] = [];
  // 🔴 What is physically in the box, built from the CATALOGUE's `unit` and
  // never from the client — the same rule as the subtotal. A client-supplied
  // `unit` would let a hostile order declare a featherweight parcel and buy
  // postage the goods cannot ship on.
  const weighed: WeighedItem[] = [];
  for (const { id, qty, pack = 1 } of items) {
    const p = catalog.find(x => x.id === id);
    if (!p) return { ok: false, error: `Product not found: ${id}` };
    // 🔴 The sold-out check has to be HERE, not only on the pack picker.
    // `pack` is bounded by the order schema at 1–1000 and is never matched
    // against the tier list, so a crafted request can name any size — the same
    // hole that let `{ qty: 1, pack: 999 }` buy 999 tablets for the price of
    // one. Greying a tile is a hint to a browser; this is the rule. It also
    // catches the honest case: a cart that was filled before the size was
    // taken off sale, on a tab left open.
    //
    // Before `reserveStock`, which runs in the orders route after this — so a
    // refusal here costs nothing and strands no reservation.
    if (packSoldOut(p, pack)) {
      return {
        ok: false,
        error: `${packTierLabel(pack, p.unit)} of ${p.name} is sold out. Please choose another size.`,
      };
    }
    const lineAmount = Math.round(packPrice(p, pack) * qty * 100) / 100;
    subtotal += lineAmount;
    // Kept so a product-scoped discount can be priced against its own lines
    // rather than against the order. Built from the CATALOGUE price, like the
    // subtotal itself — never from anything the client sent.
    // `onSale` so a code can refuse to stack on a product sale. Read from the
    // catalogue's own `salePercent`, which is what `packPrice` has already
    // applied to `lineAmount` above — so the flag and the figure describe the
    // same reduction.
    pricedLines.push({ id: p.id, amount: lineAmount, onSale: Number(p.salePercent) > 0 });
    weighed.push({ qty, pack, unit: p.unit });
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
    weighed,
    {
      orderNumber,
      // 🔴 The signed quote. When it verifies, the carriers are not asked a
      // second time at all — which is what makes the cart's price and the
      // order's price the same number by construction rather than by two
      // requests agreeing. See `quoteToken.ts`.
      quoteToken: typeof input.quote_token === 'string' ? input.quote_token : undefined,
    },
  );

  // No free-shipping threshold. Removed 2026-08-29 at the owner's instruction:
  // shipping is charged on every order whatever the subtotal. The quote from
  // validateShipping is what the customer pays.
  const shipping = quotedShipping;

  const discountResult = input.discount_code
    ? await validateDiscount(sb, input.discount_code, subtotal, input.token, pricedLines)
    : null;
  // 🔴 The popup's first-order code: valid as a coupon, but only for the
  // address it was emailed to and only on that address's first order. Refused
  // with a message rather than silently dropped — the cart already showed the
  // saving. See welcomeOffer.ts.
  if (discountResult?.valid) {
    const refusal = await welcomeCodeRefusal(sb, discountResult.code, input.email);
    if (refusal) return { ok: false, error: refusal };
    // One use per shipping address, on top of per account/email. Refused with
    // a message for the same reason as above. See couponAddress.ts.
    if (discountResult.perAccountLimit != null) {
      const atAddress = await couponAddressRefusal(sb, discountResult.code, input.address, discountResult.perAccountLimit);
      if (atAddress) return { ok: false, error: atAddress };
    }
  }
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
