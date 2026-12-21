import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from './supabase';
import { clientIp, checkRateLimit } from './admin-auth';

// Throttling for the public (unauthenticated) endpoints.
//
// Admin login was the only rate-limited route, which left every public POST open
// to abuse: review and contact spam, subscribe used to mail-bomb a third party,
// discount-code brute force, and junk-order flooding. This wraps the same
// durable check_rate_limit RPC the admin limiter uses, so buckets are shared
// across serverless instances rather than reset by every cold start.
//
// Fails OPEN: checkRateLimit falls back to an in-memory bucket if the DB call
// errors, and never blocks on infrastructure trouble. Throttling a would-be
// spammer is worth less than a customer being unable to check out.

export interface PublicLimit {
  /** Bucket prefix — keep distinct per endpoint so limits don't interfere. */
  key: string;
  max: number;
  windowMs: number;
  lockoutMs?: number;
  /** Shown to the caller. Keep it human; these reach real customers. */
  message?: string;
}

/**
 * Returns a 429 response if the caller is over its limit, else null.
 * Call at the top of a handler: `const limited = await enforce(req, {...});
 * if (limited) return limited;`
 */
export async function enforce(req: NextRequest, limit: PublicLimit): Promise<NextResponse | null> {
  const lockoutMs = limit.lockoutMs ?? limit.windowMs;
  const result = await checkRateLimit(
    createServiceClient(),
    `${limit.key}:${clientIp(req)}`,
    limit.max,
    limit.windowMs,
    lockoutMs,
  );
  if (!result.blocked) return null;

  const retryAfter = result.retryAfterSec ?? Math.ceil(lockoutMs / 1000);
  const mins = Math.max(1, Math.ceil(retryAfter / 60));
  return NextResponse.json(
    { error: limit.message ?? `Too many requests. Please try again in ${mins} minute${mins === 1 ? '' : 's'}.` },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } },
  );
}

// Per-endpoint limits. Deliberately generous where a real person might retry
// (checkout, chat) and tight where the only reason to repeat is abuse
// (subscribe, reviews, discount-code guessing).
export const LIMITS = {
  contact:  { key: 'contact',  max: 5,  windowMs: 15 * 60_000, message: 'Too many messages just now. Please try again shortly.' },
  subscribe:{ key: 'subscribe',max: 5,  windowMs: 60 * 60_000, message: 'Too many signups from this connection. Please try again later.' },
  // A shopper may ask to be told about several sold-out products in one
  // visit, so more room than a newsletter signup — but each request stores an
  // address the store will email, so it is still a tight hourly budget.
  restock:  { key: 'restock',  max: 10, windowMs: 60 * 60_000, message: 'Too many requests from this connection. Please try again later.' },
  // The popup's code request mints a real discount row, so it is the tightest
  // public budget here: one person needs one, and anything past three in an
  // hour is somebody harvesting codes.
  welcomeOffer: { key: 'welcomeOffer', max: 3, windowMs: 60 * 60_000, message: 'Too many requests from this connection. Please try again later.' },
  review:   { key: 'review',   max: 5,  windowMs: 60 * 60_000, message: 'Too many reviews submitted. Please try again later.' },
  // Marking reviews helpful. Its own bucket, NOT `review`'s: a shopper reading
  // a product page may legitimately tap several, and sharing the budget would
  // let that spend the allowance they need to actually post a review — the
  // same reasoning the review-photo upload is kept off `review` for. Generous
  // for a one-tap control, because the point is to stop a loop inflating a
  // count, not to stop a reader.
  helpful:  { key: 'helpful',  max: 40, windowMs: 60 * 60_000, message: 'Too many votes from this connection. Please try again later.' },
  chat:     { key: 'chat',     max: 30, windowMs: 10 * 60_000, message: 'You are sending messages very quickly. Please slow down.' },
  discount: { key: 'discount', max: 15, windowMs: 10 * 60_000, message: 'Too many code attempts. Please wait a few minutes.' },
  // 🔴 A public endpoint that charges a card is the classic CARD-TESTING
  // target: someone runs stolen numbers through it to find which still work,
  // and every attempt costs the store a gateway fee and reputational damage
  // with Square. A real customer needs one or two tries — a declined card
  // then a different one — so the budget is tight on purpose.
  squarePay:{ key: 'squarePay',max: 8,  windowMs: 15 * 60_000, message: 'Too many payment attempts. Please wait a few minutes or contact us.' },
  order:    { key: 'order',    max: 10, windowMs: 15 * 60_000, message: 'Too many orders from this connection. Please contact us if this is a mistake.' },
  // Generous, because it fires on every address keystroke that completes a
  // postal code and a real shopper legitimately re-quotes while editing. The
  // point isn't to stop a customer, it's to stop a loop: this is the only public
  // endpoint that spends money per call (a Shippo quote against a live carrier
  // account), so an unthrottled script here burns quota and can trip the
  // carrier's own limits, taking live rates down for everyone.
  shipping: { key: 'shipping', max: 60, windowMs: 10 * 60_000, message: 'Too many shipping quotes just now. Please try again in a moment.' },
  // Fires on every heart tap while signed in, and a customer working through the
  // shop can legitimately save a dozen in a minute. Generous for that reason —
  // the endpoint already requires a valid access token, so this is a backstop
  // against a loop, not the access control.
  favorites: { key: 'favorites', max: 120, windowMs: 10 * 60_000, message: 'Too many changes just now. Please try again in a moment.' },
  // Password reset. Tight on purpose: each call mints a WORKING recovery token
  // for whatever address is named and mails it, so an unthrottled endpoint is
  // both a way to flood a customer's inbox with live tokens and a way to spend
  // the store's sending reputation on somebody else's address. 5 an hour still
  // covers a person who mistypes their address a few times — which is exactly
  // what the customer who reported this did, trying each of their addresses in
  // turn because they could not remember which one the account used.
  passwordReset: { key: 'passwordReset', max: 5, windowMs: 60 * 60_000, message: 'Too many reset requests. Please try again in a little while.' },
} as const satisfies Record<string, PublicLimit>;
