import { NextRequest, NextResponse } from 'next/server';

/**
 * Branded payment redirect: sends the customer from 7ohyea.com/pay to the
 * external credit-card payment link, so the raw processor URL isn't exposed
 * inline on the page. Set PAYMENT_LINK (server-only) in the environment.
 *
 * Note: this hides the origin in the UI only — after the redirect the
 * customer's browser still lands on the processor's real domain. It is not a
 * way to conceal what is being sold from the processor's own review.
 */
export function GET(_req: NextRequest) {
  const link = process.env.PAYMENT_LINK || process.env.NEXT_PUBLIC_PAYMENT_LINK;
  if (!link) {
    return NextResponse.json(
      { error: 'Payment link not configured. Set PAYMENT_LINK in the environment.' },
      { status: 503 },
    );
  }
  return NextResponse.redirect(link, 302);
}
