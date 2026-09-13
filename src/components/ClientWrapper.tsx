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
      {/* Above the header, and inside the flow rather than sticky — it scrolls
          away with the top of the page instead of taking a slice of every
          viewport. The header keeps `top: 0`, so it still pins to the very top
          once the bar has gone past. */}
      <SiteNotice />
      <Header />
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
      {!ageVerified && (
        <AgeGate onPass={() => {
          document.documentElement.setAttribute('data-age-ok', '1');
          setAgeVerified(true);
        }} />
      )}
    </div>
  );
}
