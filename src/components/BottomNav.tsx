'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useCart } from '@/lib/cart';
import { useUi } from '@/lib/ui';

/**
 * Mobile primary navigation, at the bottom of the screen.
 *
 * The storefront's navigation used to live entirely in a 69px sticky header: a
 * logo, a cart pill and a hamburger. That is a desktop arrangement — on a
 * 390×844 phone the top of the screen is the hardest place for a thumb to
 * reach, and it was where every control lived. Roughly 99% of this store's
 * traffic is mobile, so the primary actions belong in the thumb zone instead.
 *
 * Four destinations, deliberately. A fifth tab makes each target narrower than
 * a fingertip, and everything else the site has (Blog, Learn, Wholesale, Terms…)
 * is reachable from Menu. Search is *not* a tab: /shop already opens with a
 * search field, so a Search tab would be a second route to the same input.
 *
 * The Menu tab opens the sheet that Header renders — see src/lib/ui.ts for why
 * the flag is shared rather than duplicated.
 *
 * Hidden at ≥769px by CSS (`.bottom-nav` in globals.css), which is also where
 * the safe-area inset and the body padding that keeps content clear of the bar
 * are defined. It is one height, in one place: `--bottom-nav-h`.
 */

const ICON = {
  strokeWidth: 1.9, fill: 'none', stroke: 'currentColor',
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
  width: 22, height: 22, viewBox: '0 0 24 24',
};

export default function BottomNav() {
  const pathname = usePathname();
  const cartCount = useCart(s => s.cartCount());
  const { navOpen, toggleNav, setNavOpen } = useUi();
  // The cart is persisted to localStorage, so its count differs between the
  // server render and the first client render. Showing it only after mount
  // avoids a hydration mismatch — same guard Header uses.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // A tab is "current" for its own section, not just its exact path, so
  // /product/orange-50 still shows Shop as where you are.
  const active = (href: string) =>
    href === '/shop' ? pathname === '/shop' || pathname?.startsWith('/product') : pathname === href;

  const tab = (isActive: boolean) => ({
    display: 'flex', flexDirection: 'column' as const, alignItems: 'center',
    justifyContent: 'center', gap: 3,
    // 48px floor: the bar is 58px tall, and a target shorter than ~44px is the
    // single most common reason a phone tap "doesn't work".
    minHeight: 48,
    padding: '6px 0 4px',
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: '0.01em',
    textDecoration: 'none',
    background: 'none',
    border: 0,
    width: '100%',
    color: isActive ? 'var(--forest)' : 'var(--ink-3)',
  });

  return (
    <nav className="bottom-nav" aria-label="Primary">
      <Link href="/shop" className="bn-tab" style={tab(active('/shop'))}
        aria-current={active('/shop') ? 'page' : undefined}>
        <svg {...ICON} aria-hidden="true">
          <path d="M3 9h18l-1.5 11a2 2 0 01-2 1.8H6.5a2 2 0 01-2-1.8L3 9z" />
          <path d="M8 9V6.5a4 4 0 018 0V9" />
        </svg>
        Shop
      </Link>

      <Link href="/cart" className="bn-tab" style={{ ...tab(active('/cart')), position: 'relative' }}
        aria-current={active('/cart') ? 'page' : undefined}>
        <span style={{ position: 'relative', display: 'block', lineHeight: 0 }}>
          <svg {...ICON} aria-hidden="true">
            <circle cx="9" cy="20" r="1.6" /><circle cx="18" cy="20" r="1.6" />
            <path d="M2 3h2.2l2.4 12.2a1.8 1.8 0 001.8 1.4h9.4a1.8 1.8 0 001.8-1.4L21 7H5" />
          </svg>
          {mounted && cartCount > 0 && (
            <span aria-hidden="true" style={{
              position: 'absolute', top: -5, right: -8,
              minWidth: 17, height: 17, padding: '0 4px',
              borderRadius: 99, background: 'var(--forest)', color: 'var(--paper)',
              fontSize: 10.5, fontWeight: 700, lineHeight: '17px', textAlign: 'center',
            }}>{cartCount > 9 ? '9+' : cartCount}</span>
          )}
        </span>
        {/* The count is decoration on the icon; the accessible name carries it. */}
        <span>Cart{mounted && cartCount > 0 ? <span className="sr-only"> ({cartCount} items)</span> : null}</span>
      </Link>

      <Link href="/account" className="bn-tab" style={tab(active('/account'))}
        aria-current={active('/account') ? 'page' : undefined}>
        <svg {...ICON} aria-hidden="true">
          <path d="M20 21v-1.8a4 4 0 00-4-4H8a4 4 0 00-4 4V21" /><circle cx="12" cy="7" r="3.6" />
        </svg>
        Account
      </Link>

      <button type="button" className="bn-tab" onClick={toggleNav}
        style={tab(navOpen)} aria-expanded={navOpen} aria-controls="mobile-nav-sheet"
        aria-label={navOpen ? 'Close menu' : 'Open menu'}>
        <svg {...ICON} aria-hidden="true">
          {navOpen
            ? <path d="M18 6L6 18M6 6l12 12" />
            : <><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>}
        </svg>
        {navOpen ? 'Close' : 'Menu'}
      </button>

      {/* Route changes come from links inside the sheet, so it has to close
          itself here rather than relying on the sheet's own unmount. */}
      <RouteCloser pathname={pathname} onRouteChange={() => setNavOpen(false)} />
    </nav>
  );
}

/** Closes the sheet whenever the path changes. Renders nothing. */
function RouteCloser({ pathname, onRouteChange }: { pathname: string | null; onRouteChange: () => void }) {
  useEffect(() => { onRouteChange(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pathname]);
  return null;
}
