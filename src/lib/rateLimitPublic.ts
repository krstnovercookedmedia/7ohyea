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
  review:   { key: 'review',   max: 5,  windowMs: 60 * 60_000, message: 'Too many reviews submitted. Please try again later.' },
  chat:     { key: 'chat',     max: 30, windowMs: 10 * 60_000, message: 'You are sending messages very quickly — please slow down.' },
  discount: { key: 'discount', max: 15, windowMs: 10 * 60_000, message: 'Too many code attempts. Please wait a few minutes.' },
  order:    { key: 'order',    max: 10, windowMs: 15 * 60_000, message: 'Too many orders from this connection. Please contact us if this is a mistake.' },
} as const satisfies Record<string, PublicLimit>;
