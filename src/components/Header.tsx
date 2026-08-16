'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { supabase } from '@/lib/supabase';
import { NAV_LINKS, MORE_LINKS, SHEET_LINKS } from '@/lib/nav';
import { useUi } from '@/lib/ui';

export default function Header() {
  const pathname = usePathname();
  const cartCount = useCart(s => s.cartCount());
  const [mounted, setMounted] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const mobileOpen = useUi(s => s.navOpen);
  const setNavOpen = useUi(s => s.setNavOpen);
  const [moreOpen, setMoreOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  // Whether the session lookup has answered yet. `userEmail` alone can't say:
  // it starts null, which is also what "signed out" looks like, so the menu
  // would offer "Create account" to someone already signed in for as long as the
  // lookup takes. Nothing auth-dependent renders until this is true.
  const [authReady, setAuthReady] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => { setUserEmail(session?.user?.email ?? null); setAuthReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => { setUserEmail((session as { user?: { email?: string } } | null)?.user?.email ?? null); setAuthReady(true); });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    setNavOpen(false);
    setMoreOpen(false);
  }, [pathname, setNavOpen]);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    document.body.classList.toggle('nav-open', mobileOpen);
    return () => { document.body.style.overflow = ''; document.body.classList.remove('nav-open'); };
  }, [mobileOpen]);

  return (
    <>
      <header style={{
        position: 'sticky', top: 0, zIndex: 100,
        background: scrolled ? 'var(--header-bg-scrolled)' : 'var(--paper)',
        backdropFilter: scrolled ? 'blur(12px)' : 'none',
        borderBottom: '1px solid var(--line)',
        transition: 'background .2s, box-shadow .2s',
        boxShadow: scrolled ? 'var(--sh-1)' : 'none',
      }}>
        <div className="wrap header-bar" style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          height: 68, gap: 24,
        }}>
          {/* Logo */}
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, textDecoration: 'none', flexShrink: 0 }}>
            {/* The lockup already contains the wordmark, so the typed "7OHYEA" that used
                to sit beside the symbol is gone — it would have said it twice, in a
                different typeface. No CSS filter either: the old mark was a silhouette
                forced black or white, and brightness(0)/invert(1) would flatten this to a
                solid blob. Two colourways exist instead, one per background. */}
            <Image
              src="/logo-lockup-light.png"
              alt="7OHYEA"
              width={128}
              height={30}
              style={{ objectFit: 'contain', display: 'block' }}
              priority
            />
          </Link>

          {/* Desktop Nav */}
          <nav style={{ display: 'flex', alignItems: 'center', gap: 4 }} className="desktop-nav">
            {NAV_LINKS.map(({ href, label }) => (
              <Link key={href} href={href} style={{
                padding: '8px 14px',
                fontSize: 14.5,
                fontWeight: 500,
                borderRadius: 'var(--r-pill)',
                color: pathname === href ? 'var(--forest)' : 'var(--ink-2)',
                background: pathname === href ? 'var(--sage-tint)' : 'transparent',
                textDecoration: 'none',
                transition: 'background .15s, color .15s',
              }}>
                {label}
              </Link>
            ))}

            {/* More dropdown */}
            <div ref={moreRef} style={{ position: 'relative' }}>
              <button
                onClick={() => setMoreOpen(o => !o)}
                style={{
                  padding: '8px 14px',
                  fontSize: 14.5,
                  fontWeight: 500,
                  borderRadius: 'var(--r-pill)',
                  color: 'var(--ink-2)',
                  display: 'flex', alignItems: 'center', gap: 5,
                  background: 'none',
                  transition: 'background .15s, color .15s',
                }}
              >
                More
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                  style={{ transform: moreOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}>
                  <path d="M6 9l6 6 6-6"/>
                </svg>
              </button>
              {moreOpen && (
                <div style={{
                  position: 'absolute', top: 'calc(100% + 8px)', right: 0,
                  background: 'var(--card)',
                  border: '1px solid var(--line)',
                  borderRadius: 'var(--r)',
                  boxShadow: 'var(--sh-2)',
                  minWidth: 200,
                  overflow: 'hidden',
                  zIndex: 200,
                }}>
                  {MORE_LINKS.map(({ href, label }) => (
                    <Link key={href} href={href} style={{
                      display: 'block',
                      padding: '11px 18px',
                      fontSize: 14,
                      color: 'var(--ink-2)',
                      textDecoration: 'none',
                      borderBottom: '1px solid var(--line-2)',
                      transition: 'background .12s',
                    }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--sage-tint)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                    >
                      {label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </nav>

          {/* Right side */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            {/* Age badge — one span, shown at EVERY width.
                There used to be two: an `.age-pill` carrying `display: 'none'`
                inline, so it never rendered anywhere, and a `.chip hide-mobile`
                that only appeared on desktop. The legal-age signal is at least as
                important on a phone, where ~99% of the traffic is, and since the
                cart and menu moved to the tab bar this is the only thing sharing
                the header with the logo.

                The red is set here rather than left to `.chip`, whose default
                border is `--line` grey and only turns red on hover — which never
                happens on a touchscreen. */}
            <span className="chip age-badge" style={{
              padding: '5px 11px', gap: 8,
              // Mono, small, letter-spaced — the same voice as the eyebrows, the
              // marquee and the product page's batch chip. A 12px sans label in a
              // hard red outline read as a warning sticker applied on top of the
              // header; in the type the site already uses for technical marks it
              // reads as part of it.
              fontFamily: 'var(--mono)', fontSize: 11, fontWeight: 600,
              letterSpacing: '0.04em',
              // Red at low alpha over a faint wash rather than full strength.
              // Still unmistakably red, but it sits in a near-white header
              // instead of shouting across it. `.chip:hover` still lifts the
              // border to solid, so the desktop hover state survives.
              background: 'rgba(223,65,63,.045)',
              borderColor: 'rgba(223,65,63,.28)',
              color: 'var(--forest)',
            }}>
              {/* Decorative — the text beside it already says 19+ only. Same
                  treatment as the footer's dot, scaled to the smaller label. */}
              <span aria-hidden="true" style={{
                width: 6, height: 6, borderRadius: '50%', flexShrink: 0,
                background: 'var(--forest)',
                boxShadow: '0 0 0 3px rgba(223,65,63,.13)',
              }} />
              19+ only
            </span>

            {/* Sign in / Account — hidden on mobile (available in mobile nav) */}
            <div className="hide-mobile">
              {userEmail ? (
                <Link href="/account" style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '9px 16px', borderRadius: 'var(--r-pill)',
                  border: '1px solid var(--line)', color: 'var(--ink-2)',
                  fontSize: 14, fontWeight: 500, textDecoration: 'none',
                  transition: 'border-color .15s, color .15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--forest)'; e.currentTarget.style.color = 'var(--forest)'; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--line)'; e.currentTarget.style.color = 'var(--ink-2)'; }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/>
                  </svg>
                  My account
                </Link>
              ) : (
                <Link href="/account/login" style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '9px 16px', borderRadius: 'var(--r-pill)',
                  border: '1px solid var(--line)', color: 'var(--ink-2)',
                  fontSize: 14, fontWeight: 500, textDecoration: 'none',
                  transition: 'border-color .15s, color .15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--forest)'; e.currentTarget.style.color = 'var(--forest)'; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--line)'; e.currentTarget.style.color = 'var(--ink-2)'; }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/>
                  </svg>
                  Sign in
                </Link>
              )}
            </div>

            {/* Cart — desktop only. On mobile it's a bottom tab, in the thumb
                zone; keeping this pill as well would be two cart buttons on a
                390px-wide screen. */}
            <Link href="/cart" className="hide-mobile" style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '11px 18px',
              borderRadius: 'var(--r-pill)',
              background: 'var(--ink)',
              color: 'var(--paper)',
              fontSize: 14,
              fontWeight: 600,
              textDecoration: 'none',
              transition: 'background .15s',
              position: 'relative',
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/>
                <line x1="3" y1="6" x2="21" y2="6"/>
                <path d="M16 10a4 4 0 01-8 0"/>
              </svg>
              Cart
              {mounted && cartCount > 0 && (
                <span style={{
                  position: 'absolute', top: -6, right: -6,
                  width: 20, height: 20,
                  borderRadius: '50%',
                  background: 'var(--forest)',
                  color: 'var(--paper)',
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'grid', placeItems: 'center',
                  border: '2px solid var(--paper)',
                }}>
                  {cartCount > 9 ? '9+' : cartCount}
                </span>
              )}
            </Link>

          </div>
        </div>
      </header>

      {/* Mobile overlay nav */}
      {mobileOpen && (
        <div id="mobile-nav-sheet" style={{
          position: 'fixed', inset: 0, zIndex: 99,
          background: 'var(--paper)',
          overflowY: 'auto',
          paddingTop: 56,
          // Clears the tab bar, which sits above this sheet so Close stays
          // tappable while it is open.
          paddingBottom: 'var(--bottom-nav-h)',
        }}>
          {/* SHEET_LINKS, not the full nav: Shop, Cart and My account are tabs
              in the bar this sheet opens from, and repeating them here made four
              of the rows lead somewhere already one tap away — while the pages
              reachable ONLY from this menu sat below them. */}
          <nav style={{ padding: '24px 24px 48px' }}>
            {SHEET_LINKS.map(({ href, label }) => (
              <Link key={href} href={href} style={{
                display: 'block',
                padding: '14px 0',
                fontSize: 18,
                fontWeight: 600,
                color: pathname === href ? 'var(--forest)' : 'var(--ink)',
                textDecoration: 'none',
                borderBottom: '1px solid var(--line-2)',
              }}>
                {label}
              </Link>
            ))}
            {/* Signed OUT only. The Account tab reaches this account's own pages
                once there is one to reach; with no session it lands on sign-in,
                which is not the same as offering to create one — so registering
                keeps a visible route. Signed in, there is nothing to add: the
                tab goes straight to the account. */}
            {authReady && !userEmail && (
              <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Link href="/account/login" className="btn btn-ghost btn-block">Sign in</Link>
                <Link href="/account/register" className="btn btn-primary btn-block">Create account</Link>
              </div>
            )}
          </nav>
        </div>
      )}

      <style>{`
        @media (max-width: 768px) {
          .desktop-nav { display: none !important; }
          /* Logo only once the cart pill and the menu button move to the tab
             bar, so the header can give 12px back to the content. */
          .header-bar { height: 56px !important; }
        }
      `}</style>
    </>
  );
}
