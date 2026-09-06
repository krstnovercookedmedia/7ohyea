'use client';

import { useRef, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { PRODUCTS } from '@/lib/products';
import type { Product } from '@/lib/products';
import { fetchWithTimeout } from '@/lib/fetchTimeout';

/* Flagship demo built around the highest-strength tablet, using the existing photo.
   All motion is CSS + scroll/pointer math — no 3D asset required yet.
   Drop a 360° frame sequence or .glb into the showcase section later for the full effect. */
const FALLBACK_P = PRODUCTS.find(p => p.id === 'orange-50') ?? PRODUCTS[0];

const SPECS = [
  {
    k: '50 mg',
    l: 'Calibrated 7-hydroxymitragynine',
    d: 'Pressed to a tight tolerance so every tablet in the batch reads the same on your analytical balance.',
  },
  {
    k: 'Lab-tested',
    l: 'Third-party verified purity',
    d: 'An independent certificate of analysis on the powder each product is pressed from: alkaloid %, heavy-metal limits, microbial screen.',
  },
  {
    k: 'Traceable',
    l: 'Batch matched to its certificate',
    d: 'The number on your packaging always matches a published report. No generic samples, no guesswork.',
  },
];

const STATS = [
  { n: 100, suf: '%', l: 'powders third-party tested' },
  { n: 50, suf: ' mg', l: 'calibrated strength' },
  { n: 48, suf: ' h', l: 'ships from BC' },
];

function Counter({ to, suffix }: { to: number; suffix: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [val, setVal] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setVal(to); return; }
    let raf = 0;
    const obs = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      obs.disconnect();
      const dur = 1100;
      let start = 0;
      const step = (t: number) => {
        if (!start) start = t;
        const p = Math.min((t - start) / dur, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        setVal(Math.round(to * eased));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.5 });
    obs.observe(el);
    return () => { obs.disconnect(); cancelAnimationFrame(raf); };
  }, [to]);

  return <span ref={ref} className="tnum">{val}{suffix}</span>;
}

export default function ShowcasePage() {
  const [P, setP] = useState<Product>(FALLBACK_P);
  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => {
        const match = (d.products as Product[] | undefined)?.find(p => p.id === 'orange-50');
        if (match) setP(match);
      })
      .catch(() => {});
  }, []);
  // Pointer-driven 3D tilt on the hero product
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const onMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    setTilt({ x: py * -16, y: px * 18 });
  }, []);
  const resetTilt = useCallback(() => setTilt({ x: 0, y: 0 }), []);

  // Scroll progress through the sticky showcase section
  const showcaseRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = showcaseRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const total = el.offsetHeight - window.innerHeight;
        const passed = Math.min(Math.max(-rect.top, 0), Math.max(total, 1));
        setProgress(total > 0 ? passed / total : 0);
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, []);
  const activeSpec = Math.min(SPECS.length - 1, Math.floor(progress * SPECS.length + 0.0001));

  return (
    <div style={{ background: '#0a0f0b', color: '#f4f7f3', overflowX: 'clip' }}>

      {/* ===== HERO ===== */}
      <section
        onMouseMove={onMove}
        onMouseLeave={resetTilt}
        style={{
          position: 'relative', minHeight: '92vh', display: 'grid', placeItems: 'center',
          background: 'radial-gradient(120% 90% at 50% 0%, #16301f 0%, #0a0f0b 60%)',
          padding: '80px 24px',
        }}
      >
        {/* glow behind product */}
        <div className="sc-float" style={{
          position: 'absolute', width: 'min(70vw, 620px)', aspectRatio: '1', borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(232,129,58,.42), rgba(232,129,58,0) 65%)',
          filter: 'blur(20px)', animation: 'glowPulse 5s ease-in-out infinite',
          top: '14%', pointerEvents: 'none',
        }} />

        {/* giant kinetic backdrop word */}
        <div aria-hidden style={{
          position: 'absolute', top: '8%', left: 0, right: 0, textAlign: 'center',
          fontFamily: 'var(--display)', fontWeight: 800, letterSpacing: '-0.04em',
          fontSize: 'clamp(3.5rem, 18vw, 17rem)', lineHeight: .8,
          color: 'transparent', WebkitTextStroke: '1px rgba(255,255,255,.08)',
          userSelect: 'none', pointerEvents: 'none',
        }}>
          50&nbsp;MG
        </div>

        <div style={{ position: 'relative', textAlign: 'center', maxWidth: 880, zIndex: 2 }}>
          <span className="mono" style={{
            fontSize: 12, letterSpacing: '0.22em', textTransform: 'uppercase',
            color: '#e8813a', display: 'inline-block', marginBottom: 24,
          }}>
            Research-grade · highest strength
          </span>

          <h1 className="display" style={{
            fontSize: 'clamp(3rem, 9vw, 7.5rem)', lineHeight: .94, letterSpacing: '-0.04em',
            margin: '0 0 26px', textShadow: '0 8px 40px rgba(0,0,0,.5)',
          }}>
            PURE<br />
            <span style={{ color: '#e8813a' }}>POTENCY.</span>
          </h1>

          {/* product image with pointer tilt */}
          <div style={{ perspective: 1000, margin: '8px auto 30px', width: 'min(78vw, 420px)' }}>
            <div className="sc-float" style={{
              aspectRatio: '1', borderRadius: 28, overflow: 'hidden',
              transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
              transformStyle: 'preserve-3d', transition: 'transform .18s ease-out',
              boxShadow: '0 40px 80px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.06)',
              animationDuration: '7s',
            }}>
              <Image src={P.img || '/products/orange-50.webp'} alt={P.name} fill sizes="420px" style={{ objectFit: 'cover' }} priority />
            </div>
          </div>

          <p style={{ fontSize: 'clamp(15px, 2.2vw, 18px)', lineHeight: 1.6, color: 'rgba(255,255,255,.7)', maxWidth: 460, margin: '0 auto 30px' }}>
            {P.blurb}
          </p>

          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href={`/product/${P.id}`} className="btn btn-lg" style={{ background: '#e8813a', color: '#0a0f0b', fontWeight: 800 }}>
              Shop {P.mg} · ${P.price}
            </Link>
            <Link href="/learn" className="btn btn-lg" style={{ background: 'transparent', color: '#f4f7f3', border: '1px solid rgba(255,255,255,.22)' }}>
              View lab data
            </Link>
          </div>
        </div>

        {/* scroll cue */}
        <div style={{ position: 'absolute', bottom: 26, left: 0, right: 0, textAlign: 'center', color: 'rgba(255,255,255,.4)', fontSize: 12, letterSpacing: '.18em' }} className="mono">
          SCROLL ↓
        </div>
      </section>

      {/* ===== MARQUEE ===== */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,.08)', borderBottom: '1px solid rgba(255,255,255,.08)', padding: '18px 0', background: '#0c130d' }}>
        <div className="sc-marquee-track">
          {Array.from({ length: 2 }).map((_, k) => (
            <span key={k} style={{ display: 'inline-flex', alignItems: 'center' }}>
              {['LAB-TESTED', 'BATCH-TRACEABLE', 'SHIPPED FROM BC', 'RESEARCH-GRADE', 'CALIBRATED STRENGTH'].map(t => (
                <span key={t} className="display" style={{ fontSize: 'clamp(20px,3vw,34px)', fontWeight: 800, letterSpacing: '-.02em', padding: '0 28px', color: 'rgba(255,255,255,.16)' }}>
                  {t} <span style={{ color: '#e8813a' }}>✦</span>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* ===== STICKY SCROLL SHOWCASE ===== */}
      <div ref={showcaseRef} style={{ position: 'relative', height: '300vh' }}>
        <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', gap: 40, padding: '0 clamp(24px, 6vw, 96px)' }} className="sc-sticky">
          {/* left: pinned product, rotates with scroll */}
          <div style={{ display: 'grid', placeItems: 'center' }}>
            <div style={{ position: 'relative', width: 'min(40vw, 440px)', aspectRatio: '1' }}>
              <div style={{
                position: 'absolute', inset: '-12%', borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(232,129,58,.35), transparent 65%)', filter: 'blur(10px)',
              }} />
              <div style={{
                position: 'relative', width: '100%', height: '100%', borderRadius: 28, overflow: 'hidden',
                transform: `rotate(${progress * 360}deg) scale(${0.9 + progress * 0.15})`,
                boxShadow: '0 30px 70px rgba(0,0,0,.5)',
              }}>
                <Image src={P.img || '/products/orange-50.webp'} alt={P.name} fill sizes="440px" style={{ objectFit: 'cover' }} />
              </div>
            </div>
          </div>

          {/* right: crossfading specs */}
          <div style={{ position: 'relative', minHeight: 240 }}>
            <span className="mono" style={{ fontSize: 12, letterSpacing: '.2em', color: '#e8813a', textTransform: 'uppercase' }}>
              0{activeSpec + 1} / 0{SPECS.length}
            </span>
            {SPECS.map((s, i) => (
              <div key={i} style={{
                position: i === 0 ? 'relative' : 'absolute', top: i === 0 ? 'auto' : 28, left: 0, right: 0,
                opacity: activeSpec === i ? 1 : 0,
                transform: activeSpec === i ? 'translateY(0)' : 'translateY(18px)',
                transition: 'opacity .45s ease, transform .45s ease',
                pointerEvents: activeSpec === i ? 'auto' : 'none',
              }}>
                <div className="display" style={{ fontSize: 'clamp(2.4rem, 6vw, 4.5rem)', fontWeight: 800, letterSpacing: '-.03em', color: '#e8813a', lineHeight: 1, marginTop: 14 }}>
                  {s.k}
                </div>
                <h2 className="display" style={{ fontSize: 'clamp(1.3rem, 3vw, 2rem)', margin: '14px 0 12px' }}>{s.l}</h2>
                <p style={{ fontSize: 16, lineHeight: 1.65, color: 'rgba(255,255,255,.66)', maxWidth: 420 }}>{s.d}</p>
              </div>
            ))}
            {/* progress bar */}
            <div style={{ marginTop: 200, height: 3, background: 'rgba(255,255,255,.1)', borderRadius: 99, overflow: 'hidden', maxWidth: 420 }}>
              <div style={{ height: '100%', width: `${progress * 100}%`, background: '#e8813a', borderRadius: 99 }} />
            </div>
          </div>
        </div>
      </div>

      {/* ===== STATS ===== */}
      <section style={{ padding: 'clamp(60px, 10vw, 120px) 24px', textAlign: 'center', borderTop: '1px solid rgba(255,255,255,.08)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 'clamp(32px, 8vw, 96px)', flexWrap: 'wrap', maxWidth: 900, margin: '0 auto' }}>
          {STATS.map(s => (
            <div key={s.l}>
              <div className="display" style={{ fontSize: 'clamp(3rem, 8vw, 5.5rem)', fontWeight: 800, letterSpacing: '-.04em', color: '#e8813a', lineHeight: 1 }}>
                <Counter to={s.n} suffix={s.suf} />
              </div>
              <div style={{ fontSize: 14, color: 'rgba(255,255,255,.55)', marginTop: 8, textTransform: 'uppercase', letterSpacing: '.08em' }} className="mono">{s.l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ===== BOLD CTA ===== */}
      <section style={{ position: 'relative', padding: 'clamp(70px, 12vw, 150px) 24px', textAlign: 'center', background: '#e8813a', color: '#0a0f0b', overflow: 'hidden' }}>
        <div aria-hidden style={{
          position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
          fontFamily: 'var(--display)', fontWeight: 800, fontSize: 'clamp(4rem, 22vw, 22rem)',
          color: 'rgba(10,15,11,.06)', letterSpacing: '-.05em', userSelect: 'none', pointerEvents: 'none', lineHeight: .8,
        }}>
          7OH
        </div>
        <div style={{ position: 'relative' }}>
          <h2 className="display" style={{ fontSize: 'clamp(2.4rem, 7vw, 5rem)', fontWeight: 800, letterSpacing: '-.04em', lineHeight: .98, margin: '0 auto 22px', maxWidth: 720 }}>
            The reference standard,<br />domestically shipped.
          </h2>
          <p style={{ fontSize: 17, lineHeight: 1.6, maxWidth: 480, margin: '0 auto 34px', opacity: .8 }}>
            Calibrated, lab-tested, traceable. Supplied for analytical and laboratory work, not for human consumption.
          </p>
          <Link href="/shop" className="btn btn-primary btn-lg" style={{ fontWeight: 800 }}>
            Shop the catalog →
          </Link>
        </div>
      </section>

      {/* demo banner */}
      <div style={{ padding: '14px 24px', textAlign: 'center', background: '#0a0f0b', color: 'rgba(255,255,255,.4)', fontSize: 12.5 }} className="mono">
        DEMO CONCEPT · /showcase · not linked from the live site
      </div>

      <style>{`
        @media (max-width: 760px) {
          .sc-sticky { grid-template-columns: 1fr !important; gap: 24px !important; text-align: center; }
          .sc-sticky > div:last-child { min-height: 280px !important; }
          .sc-sticky p { margin-left: auto; margin-right: auto; }
        }
      `}</style>
    </div>
  );
}
