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
  city: shortText(80).optional(),
  province: shortText(10).optional(),
  postal: shortText(12).optional(),
  country: shortText(4).optional(),
}).passthrough();

export const createOrderSchema = z.object({
  email,
  name: shortText(120).optional(),
  items: z.array(orderLine).min(1).max(50),
  address: address.optional(),
  // A claim only; validateShipping re-quotes and ignores anything unmatched.
  shipping: z.coerce.number().min(0).max(10_000).optional(),
  // Which service the shopper picked. Only used to tell two equally-priced rates
  // apart, so it can't influence the price — hence a plain length cap rather than
  // an enum of carrier names, which would reject any carrier we haven't hardcoded.
  shipping_method: shortText(120).optional(),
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

export const discountCheckSchema = z.object({
  code: shortText(40).min(1),
  subtotal: z.coerce.number().min(0).max(1_000_000).optional(),
  token: z.string().max(4000).optional(),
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
});

export const chatSchema = z.object({
  message: shortText(2000).min(1).optional(),
  conversation: shortText(80).optional(),
  page: shortText(200).optional(),
  context: shortText(500).optional(),
  email: email.optional(),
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
