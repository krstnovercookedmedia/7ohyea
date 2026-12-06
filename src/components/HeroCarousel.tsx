'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';

export interface HeroSlide {
  src: string;
  alt: string;
  objectPosition?: string;
}

// Auto-rotating hero background: crossfades through `slides`, pauses for
// prefers-reduced-motion, and (optionally) shows small tap-to-jump dots.
// Each slide renders its own `alt` (2026-12-06: was hardcoded alt="", which
// Babylovegrowth Site health flagged as missing alt text on the home page). The dots
// stay real, focusable buttons.
export default function HeroCarousel({
  slides,
  intervalMs = 6000,
  showDots = true,
  showArrows = true,
  className,
}: {
  slides: HeroSlide[];
  intervalMs?: number;
  showDots?: boolean;
  showArrows?: boolean;
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const next = () => setIndex((i) => (i + 1) % slides.length);
  const prev = () => setIndex((i) => (i - 1 + slides.length) % slides.length);

  // Re-armed on every index change (auto or manual) so a manual pick gets a
  // full fresh interval instead of being overridden moments later.
  useEffect(() => {
    if (slides.length <= 1) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setTimeout(next, intervalMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, slides.length, intervalMs]);

  if (slides.length === 0) return null;

  return (
    <div className={className} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {slides.map((s, i) => (
        <Image
          key={s.src}
          src={s.src}
          alt={s.alt}
          fill
          priority={i === 0}
          quality={90}
          sizes="100vw"
          style={{
            objectFit: 'cover',
            objectPosition: s.objectPosition || '72% center',
            opacity: i === index ? 1 : 0,
            zIndex: i === index ? 1 : 0,
            transition: 'opacity 1.4s ease',
            willChange: 'opacity',
          }}
        />
      ))}
      {showArrows && slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={prev}
            aria-label="Previous slide"
            className="hero-carousel-arrow"
            style={{ position: 'absolute', top: '50%', left: 16, transform: 'translateY(-50%)', zIndex: 2 }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Next slide"
            className="hero-carousel-arrow"
            style={{ position: 'absolute', top: '50%', right: 16, transform: 'translateY(-50%)', zIndex: 2 }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6"/></svg>
          </button>
        </>
      )}
      {showDots && slides.length > 1 && (
        <div style={{ position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 7, zIndex: 2 }}>
          {slides.map((s, i) => (
            <button
              key={s.src}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show slide ${i + 1} of ${slides.length}`}
              aria-current={i === index}
              style={{
                width: i === index ? 20 : 7,
                height: 7,
                borderRadius: 99,
                background: i === index ? '#fff' : 'rgba(255,255,255,.45)',
                transition: 'all .25s',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
