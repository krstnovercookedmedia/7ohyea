'use client';

import { useState, useEffect } from 'react';
import AgeGate from './AgeGate';
import Header from './Header';
import Footer from './Footer';

export default function ClientWrapper({ children }: { children: React.ReactNode }) {
  const [ageVerified, setAgeVerified] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      const verified = localStorage.getItem('7oh_age') === '1';
      setAgeVerified(verified);
    } catch {
      setAgeVerified(false);
    }
  }, []);

  // Don't render until we've checked localStorage (avoid flash)
  if (ageVerified === null) {
    return (
      <div style={{
        position: 'fixed', inset: 0,
        background: 'var(--forest-darker)',
        display: 'grid', placeItems: 'center',
      }}>
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 10,
        }}>
          <div style={{
            width: 36, height: 36, borderRadius: '50%',
            background: 'var(--forest)',
            display: 'grid', placeItems: 'center',
          }}>
            <div style={{
              width: 8, height: 8, borderRadius: '50%',
              background: 'var(--paper)',
            }} />
          </div>
          <span className="display" style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
            <span style={{ color: '#7fb89a' }}>7OH</span>
            <span style={{ color: 'var(--paper)' }}>YEA</span>
          </span>
        </div>
      </div>
    );
  }

  if (!ageVerified) {
    return <AgeGate onPass={() => setAgeVerified(true)} />;
  }

  return (
    <div className="app-shell">
      <Header />
      <main className="main-content">
        {children}
      </main>
      <Footer />
    </div>
  );
}
