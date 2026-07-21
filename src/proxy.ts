import { NextRequest, NextResponse } from 'next/server';
import { deriveAttribution } from '@/lib/attribution';

/**
 * First-party traffic attribution (Option A — native cookie engine).
 *
 * Runs on Vercel's Edge on every page request. On a visitor's FIRST touch it
 * reads the Referer header + URL params, resolves the traffic origin, and
 * writes a 30-day HttpOnly first-party cookie. Because it's server-set at the
 * edge (before any JS runs) and HttpOnly, it survives ad-blockers and client
 * scripts. The checkout API later reads this cookie and stamps the origin onto
 * the order record. First touch wins — an existing cookie is never overwritten.
 */
export const COOKIE = 'first_touch_source';

export function proxy(req: NextRequest) {
  const res = NextResponse.next();

  // First-touch wins — never overwrite an existing attribution cookie.
  if (req.cookies.get(COOKIE)) return res;

  // Referring host, ignoring internal navigation from our own domain.
  let referrerHost = '';
  const ref = req.headers.get('referer') || '';
  if (ref) {
    try {
      const h = new URL(ref).hostname;
      if (h && h !== req.nextUrl.hostname) referrerHost = h;
    } catch { /* malformed referer — treat as direct */ }
  }

  const attr = deriveAttribution(
    req.nextUrl.searchParams,
    referrerHost,
    req.nextUrl.pathname,
    new Date().toISOString(),
  );

  res.cookies.set(COOKIE, encodeURIComponent(JSON.stringify(attr)), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30, // 30 days
  });

  return res;
}

// Run on page routes only — skip API, Next internals, and static assets.
export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\..*).*)'],
};
