'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { supabase } from '@/lib/supabase';

const NAV_LINKS = [
  { href: '/shop', label: 'Shop' },
  { href: '/learn', label: 'Handling & purity' },
  { href: '/blog', label: 'Blog' },
  { href: '/about', label: 'About' },
];

const MORE_LINKS = [
  { href: '/reviews', label: 'Customer reviews' },
  { href: '/legality', label: 'Is 7OH legal?' },
  { href: '/wholesale', label: 'Wholesale' },
  { href: '/shipping', label: 'Shipping & returns' },
  { href: '/partner', label: 'Partner program' },
  { href: '/contact', label: 'Contact' },
  { href: '/terms', label: 'Terms' },
];

export default function Header() {
  const pathname = usePathname();
  const cartCount = useCart(s => s.cartCount());
  const [mounted, setMounted] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setUserEmail(session?.user?.email ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => { setUserEmail((session as { user?: { email?: string } } | null)?.user?.email ?? null); });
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
    setMobileOpen(false);
    setMoreOpen(false);
  }, [pathname]);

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
        <div className="wrap" style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          height: 68, gap: 24,
        }}>
          {/* Logo */}
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, textDecoration: 'none', flexShrink: 0 }}>
            <Image
              src="/logo.png"
              alt="7OHYEA"
              width={36}
              height={36}
              style={{ objectFit: 'contain', display: 'block', filter: 'brightness(0)' }}
              priority
            />
            <span className="display" style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink)' }}>
              <span style={{ color: 'var(--forest)' }}>7OH</span>YEA
            </span>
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
            {/* 19+ pill */}
            <span style={{
              display: 'none',
              alignItems: 'center',
              padding: '5px 12px',
              borderRadius: 'var(--r-pill)',
              background: 'var(--warn-bg)',
              color: 'var(--warn)',
              fontSize: 12,
              fontFamily: 'var(--mono)',
              fontWeight: 600,
              letterSpacing: '0.04em',
            }} className="age-pill">
              19+ only
            </span>

            <span className="chip hide-mobile" style={{ padding: '5px 12px', fontSize: 12 }}>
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

            {/* Cart */}
            <Link href="/cart" style={{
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

            {/* Mobile hamburger */}
            <button
              onClick={() => setMobileOpen(o => !o)}
              style={{
                display: 'none',
                padding: '8px',
                borderRadius: 'var(--r-sm)',
                color: 'var(--ink)',
              }}
              className="mobile-menu-btn"
              aria-label="Menu"
            >
              {mobileOpen ? (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              ) : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="3" y1="6" x2="21" y2="6"/>
                  <line x1="3" y1="12" x2="21" y2="12"/>
                  <line x1="3" y1="18" x2="21" y2="18"/>
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile overlay nav */}
      {mobileOpen && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 99,
          background: 'var(--paper)',
          overflowY: 'auto',
          paddingTop: 68,
        }}>
          <nav style={{ padding: '24px 24px 48px' }}>
            {[...NAV_LINKS, ...MORE_LINKS].map(({ href, label }) => (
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
            <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {userEmail ? (
                <Link href="/account" className="btn btn-ghost btn-block">My account</Link>
              ) : (
                <>
                  <Link href="/account/login" className="btn btn-ghost btn-block">Sign in</Link>
                  <Link href="/account/register" className="btn btn-ghost btn-block">Create account</Link>
                </>
              )}
              <Link href="/cart" className="btn btn-primary btn-block">
                Cart {cartCount > 0 && `(${cartCount})`}
              </Link>
            </div>
          </nav>
        </div>
      )}

      <style>{`
        @media (max-width: 768px) {
          .desktop-nav { display: none !important; }
          .age-pill { display: none !important; }
          .mobile-menu-btn { display: flex !important; }
        }
        @media (min-width: 769px) {
          .mobile-menu-btn { display: none !important; }
        }
      `}</style>
    </>
  );
}
