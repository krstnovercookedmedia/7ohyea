import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';

// Request schemas for the public API.
//
// Validation used to be ad-hoc: each route clamped whatever its author
// remembered to clamp, and several clamped nothing. That works until it doesn't —
// correctness depended on remembering, per route, every time. Declaring the
// shape once makes it structural instead.
//
// Two rules throughout:
//   • cap every string, so a request body can't be used to write megabytes into
//     a text column or an email;
//   • coerce and bound every number, so NaN/Infinity/negatives never reach
//     arithmetic or a DB comparison (a NaN comparison is silently false).
//
// Money is NOT taken from the client at all — see src/lib/checkout.ts. Fields
// like `shipping` are accepted only as a *claim* that gets re-quoted.

const email = z.string().trim().toLowerCase().min(3).max(254).email();
const shortText = (max: number) => z.string().trim().max(max);

/** Cart line. `qty` counts packs; `pack` is units per pack. */
export const orderLine = z.object({
  id: shortText(80).min(1),
  qty: z.coerce.number().int().min(1).max(1000),
  pack: z.coerce.number().int().min(1).max(1000).optional(),
});

export const address = z.object({
  street: shortText(160).optional(),
  // Apartment / unit / suite. Optional everywhere — a house has none — and
  // unvalidated beyond a length cap, because there is no format: "Apt 4",
  // "#12" and "Unit B, buzz 204" are all real answers a customer types.
  unit: shortText(80).optional(),
  city: shortText(80).optional(),
  province: shortText(10).optional(),
  postal: shortText(12).optional(),
  country: shortText(4).optional(),
  // The courier's contact number. Optional HERE and required in the checkout
  // form: this schema also validates the shipping-quote endpoint, where no phone
  // has been typed yet, and rejecting a rate request for a missing phone would
  // break quoting for everyone. The order route enforces it.
  phone: shortText(32).optional(),
}).passthrough();

export const createOrderSchema = z.object({
  email,
  // A note to the shop from the customer, typed at checkout. Capped rather
  // than validated — there is nothing to validate, it is prose. 500 is long
  // enough for real instructions and short enough that it cannot be used to
  // push a wall of text into an order email.
  notes: shortText(500).optional(),
  // 🔴 The newsletter opt-in. A BOOLEAN, never a truthy string: the route
  // honours it only as an explicit `true`, so a stray "false" or "0" cannot
  // subscribe somebody who did not tick the box. Optional, so an older cart
  // bundle that does not send it still checks out.
  subscribe: z.boolean().optional(),
  name: shortText(120).optional(),
  items: z.array(orderLine).min(1).max(50),
  address: address.optional(),
  // A claim only; validateShipping re-quotes and ignores anything unmatched.
  shipping: z.coerce.number().min(0).max(10_000).optional(),
  // Which service the shopper picked. Only used to tell two equally-priced rates
  // apart, so it can't influence the price — hence a plain length cap rather than
  // an enum of carrier names, which would reject any carrier we haven't hardcoded.
  shipping_method: shortText(120).optional(),
  // The signed quote `/api/shipping-rates` issued. Opaque here on purpose: it
  // is verified cryptographically in `quoteToken.ts`, so the only thing a
  // schema can usefully do is cap its length. A zod shape for it would be a
  // second, weaker copy of that check — and rejecting a malformed token with a
  // 400 would turn a graceful fall-back-to-re-quote into a failed checkout.
  quote_token: z.string().max(2000).optional(),
  discount_code: shortText(40).optional(),
  referral_code: shortText(40).optional(),
  points_redeem: z.coerce.number().int().min(0).max(1_000_000).optional(),
  payment_method: z.enum(['card', 'etransfer', 'crypto']).optional(),
  token: z.string().max(4000).optional(),
  // Attribution is non-critical metadata, so it TRUNCATES rather than rejects.
  // A long UTM-laden landing path must never turn a real sale into a 400.
  attribution: z.record(z.string(), z.coerce.string().transform(v => v.slice(0, 300))).optional(),
}).passthrough();

export const contactSchema = z.object({
  name: shortText(120).optional(),
  email: email.optional(),
  subject: shortText(200).optional(),
  message: shortText(5000).min(1),
  type: shortText(40).optional(),
});

export const subscribeSchema = z.object({ email });

// "Notify me when it's back". The product id is a catalogue slug — the route
// still checks it names a real product, so this only bounds the shape.
export const restockAlertSchema = z.object({
  email,
  product_id: z.string().trim().min(1).max(80).regex(/^[a-z0-9][a-z0-9-]*$/),
});

// The popup's first-order code. The address is the whole request: the code is
// derived from it server-side and EMAILED, never shown, so one inbox gets one.
export const welcomeOfferSchema = z.object({ email });

export const discountCheckSchema = z.object({
  code: shortText(40).min(1),
  subtotal: z.coerce.number().min(0).max(1_000_000).optional(),
  token: z.string().max(4000).optional(),
  // What is in the cart, so a product-scoped code can be priced against its own
  // lines. Ids and quantities only — the route prices them from the catalogue,
  // never from anything the browser claims a line is worth.
  items: z.array(z.object({
    id: shortText(80).min(1),
    qty: z.coerce.number().int().min(1).max(1000),
    pack: z.coerce.number().int().min(1).max(1000).optional(),
  })).max(100).optional(),
});

export const reviewSchema = z.object({
  product_id: shortText(80).min(1),
  name: shortText(80).min(1),
  role: shortText(80).optional(),
  // Optional: used to match the reviewer against a paid order for the
  // "Verified" badge, not displayed publicly.
  email: email.optional(),
  rating: z.coerce.number().int().min(1).max(5),
  comment: shortText(4000).min(10),
  // Shape only. WHICH urls are acceptable is decided by sanitizeReviewImages()
  // in the route, against the server's own Supabase URL — a zod .url() here
  // would happily pass https://evil.example/x.webp.
  images: z.array(z.string().max(500)).max(10).optional(),
});

// The chat route reads `body` (the message text), not `message`. The schema
// said `message` and was never wired up, so it described an endpoint that does
// not exist — worse than no schema, because it reads as coverage.
export const chatSchema = z.object({
  body: shortText(2000),
  token: z.string().min(1).max(4000),
  conversationId: shortText(80).optional(),
  email: email.optional(),
  name: shortText(120).optional(),
  topic: shortText(80).optional(),
  page: shortText(200).optional(),
  context: shortText(500).optional(),
}).passthrough();

/** Client-side crash reports. Public, so everything is capped hard. */
export const clientReportSchema = z.object({
  kind: shortText(40).optional(),
  message: shortText(500).optional(),
  stack: shortText(2000).optional(),
  path: shortText(300).optional(),
  digest: shortText(100).optional(),
}).passthrough();

export const reviewHelpfulSchema = z.object({ id: shortText(80).min(1) });

/** Address is a claim used only to fetch quotes; nothing here reaches pricing. */
export const shippingRatesSchema = z.object({
  address: z.object({
    postal: shortText(12).optional(),
    province: shortText(10).optional(),
    city: shortText(80).optional(),
    street: shortText(160).optional(),
    unit: shortText(80).optional(),
    country: shortText(4).optional(),
  }).passthrough().optional(),
  items: z.array(orderLine).max(50).optional(),
}).passthrough();

/** Called right after Supabase sign-up; userId is verified against auth after. */
export const welcomeSchema = z.object({
  userId: z.string().min(1).max(80),
  name: shortText(120).optional(),
});

/**
 * Paying for an order by card through Square.
 *
 * 🔴 **THERE IS NO AMOUNT HERE, DELIBERATELY.** The figure charged is read
 * from the order row on the server. A body-supplied amount would let a
 * crafted request pay a dollar for a $400 basket — the same rule the subtotal
 * and the parcel's `unit` already follow.
 *
 * ⚠️ `idempotencyKey` comes from the CLIENT and must be reused across a retry
 * of the same attempt, which is what makes a dropped connection safe. A new
 * attempt (a second card after a decline) is a new key. Square caps it at 45
 * characters; a UUID is 36.
 */
export const squarePaySchema = z.object({
  orderNumber: z.string().trim().min(3).max(40),
  sourceId: z.string().trim().min(1).max(1024),
  idempotencyKey: z.string().trim().min(8).max(45),
  /**
   * Square's 3-D Secure verification token, from `payments.verifyBuyer()`.
   *
   * 🔴 **OPTIONAL, and it has to be.** Square returns no token when it judged
   * the card needed no challenge, which is the ordinary outcome for most
   * Canadian cards — so requiring it here would 400 the majority of honest
   * card payments. Its absence is normal; its presence is a bonus that moves
   * chargeback liability to the issuer.
   */
  verificationToken: z.string().trim().min(1).max(4096).optional(),
});

export const abandonedCartSchema = z.object({
  email,
  items: z.array(orderLine).max(50).optional(),
  subtotal: z.coerce.number().min(0).max(1_000_000).optional(),
}).passthrough();

/**
 * `token` is a Supabase access token, resolved to a user server-side.
 *
 * ⚠️ **Optional, and it has to be.** A guest has no token, so the product page
 * posts `{}` — and while this required one, that came back 400, the page fell
 * back to `enabled: false`, and the "earn a point for a review, you'll need an
 * account" line meant for guests never appeared for anyone. The route already
 * treats an unresolvable token as signed-out, which is the correct answer for a
 * guest; rejecting the request was a schema being stricter than the handler.
 */
export const loyaltySchema = z.object({
  token: z.string().max(4000).optional(),
  detail: z.coerce.boolean().optional(),
}).passthrough();

/**
 * Saved products. `ids` is optional because the same shape serves three calls:
 * pull (no ids), first-sync merge (the device's ids), and replace (the new list).
 * The array is capped here as well as in sanitizeIds — the schema stops an
 * oversized body being parsed at all, sanitizeIds decides what's storable.
 */
export const favoritesSchema = z.object({
  token: z.string().min(1).max(4000),
  ids: z.array(shortText(64)).max(500).optional(),
}).passthrough();

export const loyaltyQuerySchema = z.object({
  token: z.string().max(4000).optional(),
  points: z.coerce.number().int().min(0).max(1_000_000).optional(),
  subtotal: z.coerce.number().min(0).max(1_000_000).optional(),
}).passthrough();

/**
 * Parse a JSON body against a schema.
 *
 * Returns either the typed value or a ready 400 response. The message is
 * deliberately generic — field-level detail on a public endpoint tells a prober
 * how to shape the next attempt, and a real customer can't act on it anyway.
 */
export async function parseBody<T extends z.ZodType>(
  req: NextRequest,
  schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, response: NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, response: NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }) };
  }
  return { ok: true, data: parsed.data };
}
