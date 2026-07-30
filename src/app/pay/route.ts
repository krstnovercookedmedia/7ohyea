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
// Optional hardcoded fallback — paste the card payment link here if you'd
// rather not set a Vercel env var. Env var takes precedence when present.
// Square hosted payment page (vendor shows as "Ember Peaks Inc."; customer
// enters their order total). Swap this if the processor ever changes.
const PAYMENT_LINK_FALLBACK = 'https://square.link/u/e5PKWoZq';

export function GET(req: NextRequest) {
  const link =
    process.env.PAYMENT_LINK ||
    process.env.NEXT_PUBLIC_PAYMENT_LINK ||
    PAYMENT_LINK_FALLBACK;

  if (!link) {
    // Not configured yet — send the customer somewhere useful instead of a
    // raw error. The checkout screen still offers e-Transfer & crypto.
    const url = new URL('/contact?reason=card-payment', req.url);
    return NextResponse.redirect(url, 302);
  }
  return NextResponse.redirect(link, 302);
}
