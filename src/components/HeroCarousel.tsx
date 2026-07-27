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
// Purely decorative photos get alt="" so screen readers skip them; the dots
// stay real, focusable buttons.
export default function HeroCarousel({
  slides,
  intervalMs = 6000,
  showDots = true,
  className,
}: {
  slides: HeroSlide[];
  intervalMs?: number;
  showDots?: boolean;
  className?: string;
}) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % slides.length), intervalMs);
    return () => clearInterval(t);
  }, [slides.length, intervalMs]);

  if (slides.length === 0) return null;

  return (
    <div className={className} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {slides.map((s, i) => (
        <Image
          key={s.src}
          src={s.src}
          alt=""
          fill
          priority={i === 0}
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
