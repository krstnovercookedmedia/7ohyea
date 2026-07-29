'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import AgeGate from './AgeGate';
import Header from './Header';
import Footer from './Footer';
import ChatWidget from './ChatWidget';
import CatalogSync from './CatalogSync';
import { captureAttribution } from '@/lib/attribution';

export default function ClientWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith('/admin');
  const [ageVerified, setAgeVerified] = useState<boolean | null>(null);

  useEffect(() => {
    captureAttribution(); // record sales source on first landing
    try {
      const verified = localStorage.getItem('7oh_age') === '1';
      setAgeVerified(verified);
    } catch {
      setAgeVerified(false);
    }
  }, []);

  // Admin runs standalone — no storefront header/footer/age-gate/chat widget.
  if (isAdmin) return <>{children}</>;

  // Don't render until we've checked localStorage (avoid flash)
  if (ageVerified === null) {
    return (
      <div style={{
        position: 'fixed', inset: 0,
        background: 'var(--forest-darker)',
        display: 'grid', placeItems: 'center',
      }}>
        <Image
          src="/logo.png"
          alt="7OHYEA"
          width={64}
          height={64}
          style={{ objectFit: 'contain', filter: 'invert(1)', opacity: 0.9 }}
          priority
        />
      </div>
    );
  }

  if (!ageVerified) {
    return <AgeGate onPass={() => setAgeVerified(true)} />;
  }

  return (
    <div className="app-shell">
      <CatalogSync />
      <Header />
      <main className="main-content">
        {children}
      </main>
      <Footer />
      <ChatWidget />
    </div>
  );
}
