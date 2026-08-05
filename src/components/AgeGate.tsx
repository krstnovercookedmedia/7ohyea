'use client';
import Image from 'next/image';
import { useEffect } from 'react';

interface AgeGateProps {
  onPass: () => void;
}

export default function AgeGate({ onPass }: AgeGateProps) {
  // The page now renders behind this overlay, so stop it scrolling underneath
  // while the gate is up. Scoped to the gate's own lifetime rather than done in
  // global CSS — a stylesheet rule would also lock /admin, which has no gate.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  const handleEnter = () => {
    try {
      localStorage.setItem('7oh_age', '1');
    } catch {}
    onPass();
  };

  return (
    <div className="age-gate" style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'var(--forest-darker)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '24px',
    }}>
      <div style={{
        background: 'var(--card)',
        borderRadius: 'var(--r-xl)',
        padding: '52px 48px',
        maxWidth: 460,
        width: '100%',
        textAlign: 'center',
        boxShadow: 'var(--sh-3)',
        border: '1px solid var(--line-2)',
      }}>
        {/* Logo */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 28 }}>
          <Image src="/logo.png" alt="7OHYEA" width={72} height={72} style={{ objectFit: 'contain', filter: 'brightness(0)' }} />
        </div>
        <div style={{ display: 'none' }}>
          <div style={{
            width: 44, height: 44, borderRadius: '50%',
            background: 'var(--forest)',
            display: 'grid', placeItems: 'center',
            flexShrink: 0,
          }}>
            <div style={{
              width: 10, height: 10, borderRadius: '50%',
              background: 'var(--paper)',
            }} />
          </div>
          <span className="display" style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
            <span style={{ color: 'var(--forest)' }}>7OH</span>
            <span style={{ color: 'var(--ink)' }}>YEA</span>
          </span>
        </div>

        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          background: 'var(--warn-bg)',
          color: 'var(--warn)',
          borderRadius: 'var(--r-pill)',
          padding: '7px 16px',
          fontSize: 12,
          fontFamily: 'var(--mono)',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          marginBottom: 24,
        }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"/>
            <path d="M12 8v5M12 16h.01"/>
          </svg>
          Age verification required
        </div>

        <h1 className="display" style={{
          fontSize: 28, fontWeight: 700,
          letterSpacing: '-0.02em', lineHeight: 1.1,
          marginBottom: 14,
          color: 'var(--ink)',
        }}>
          This site is for adults 19+ only.
        </h1>

        <p style={{
          fontSize: 15, lineHeight: 1.6,
          color: 'var(--ink-3)',
          marginBottom: 32,
          maxWidth: 340, margin: '0 auto 32px',
        }}>
          7ohyea sells research-grade 7-hydroxymitragynine for laboratory and analytical use only. You must be 19 years or older to enter.
        </p>

        <button
          className="btn btn-primary btn-lg btn-block"
          onClick={handleEnter}
          style={{ marginBottom: 14 }}
        >
          I&apos;m 19 or older — enter
        </button>

        <div>
          <a
            href="https://www.google.com"
            style={{
              fontSize: 13.5,
              color: 'var(--ink-3)',
              textDecoration: 'none',
              display: 'inline-block',
              padding: '8px 0',
            }}
          >
            Leave this site
          </a>
        </div>

        <p style={{
          fontSize: 12,
          color: 'var(--ink-4)',
          marginTop: 24,
          lineHeight: 1.5,
        }}>
          Products are for research use only and are not intended for human consumption.
        </p>
      </div>
    </div>
  );
}
