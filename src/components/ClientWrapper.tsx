'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import AgeGate from './AgeGate';
import Header from './Header';
import Footer from './Footer';
import ChatWidget from './ChatWidget';
import CatalogSync from './CatalogSync';
import FavoritesSync from './FavoritesSync';
import BottomNav from './BottomNav';
import SiteNotice from './SiteNotice';
import SaleBanner from './SaleBanner';
import { captureAttribution } from '@/lib/attribution';

export default function ClientWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith('/admin');
  // Starts false, NOT null. The old null-then-splash pattern meant that during
  // server rendering the wrapper always returned a splash screen and never
  // rendered children — so no storefront content reached the HTML at all and the
  // whole site was client-rendered for crawlers. Children now always render and
  // the gate overlays them; the inline script in layout.tsx hides the gate before
  // paint for anyone who already passed it.
  const [ageVerified, setAgeVerified] = useState(false);

  useEffect(() => {
    captureAttribution(); // record sales source on first landing
    try {
      if (localStorage.getItem('7oh_age') === '1') setAgeVerified(true);
    } catch {
      // Storage blocked (private mode, embedded webview): leave the gate up
      // rather than assuming consent.
    }
  }, []);

  // Admin runs standalone — no storefront header/footer/age-gate/chat widget.
  if (isAdmin) return <>{children}</>;

  return (
    <div className="app-shell">
      <CatalogSync />
      {/* Mirrors saved products to the account when signed in. Here rather than
          in the heart button: a product can be saved from a card, a product page
          or the buy row, and every future one would have to remember. */}
      <FavoritesSync />
      {/* 🔴 ONE sticky wrapper around BOTH, not two sticky siblings.
          The owner asked (2026-09-13) for the notice to stay put while
          scrolling. The obvious way to do that — `position: sticky; top: 0` on
          the notice itself — is wrong, and wrong in a way that looks like the
          feature working until you scroll: the header is ALSO `top: 0`, so both
          pin to the same line and the header, at a higher z-index, paints over
          the notice. The bar would vanish on scroll, which is the exact
          complaint being fixed.
          The alternative — offsetting the header by the notice's height —
          needs a number that changes with wrapping (55px on a phone, 44 at
          768, 46 at 1280), so it would be wrong at some width by construction.
          A wrapper needs no arithmetic: they move as one block. */}
      <div className="site-top">
        <SiteNotice />
        {/* The Black Friday signup bar (2026-11-28), directly under the red
            notice. Switched off in /admin → Promotions; see saleBanner.ts. */}
        <SaleBanner />
        {/* The yellow e-Transfer bar (`EtransferBanner.tsx`) was taken off the
            site 2026-11-14, no longer needed. The checkout boxes stay. To bring
            it back: re-import it and render it here, between the two. */}
        <Header />
      </div>
      <main className="main-content">
        {children}
      </main>
      <Footer />
      <ChatWidget />
      {/* Mobile primary nav. Hidden at >=769px by CSS rather than by a JS
          breakpoint check, so it needs no viewport state and cannot flash. */}
      <BottomNav />
      {/* Overlay, not a replacement. Also stamps the document so the pre-paint
          script in layout.tsx agrees with React on later navigations. */}
      {/* The first-order popup (WelcomePopup) was REMOVED 2026-10-24 at the
          owner's request. The component and its rules are kept so it can come
          back with one line; see CLAUDE.md. */}
      {!ageVerified && (
        <AgeGate onPass={() => {
          document.documentElement.setAttribute('data-age-ok', '1');
          setAgeVerified(true);
        }} />
      )}
    </div>
  );
}
