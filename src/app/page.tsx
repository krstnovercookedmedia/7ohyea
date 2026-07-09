'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import ProductCard from '@/components/ProductCard';
import AnimateIn from '@/components/AnimateIn';
import { PRODUCTS, FEATURED_IDS, FAQ } from '@/lib/products';

const REASSURANCE = [
  { k: 'Third-party lab tested', v: 'Every batch independently verified for purity and alkaloid content before it ships' },
  { k: 'Calibrated strengths', v: '15 / 30 / 50 mg tablets — consistent, reproducible, and clearly labelled' },
  { k: 'No waitlist. No prescription.', v: 'Order privately online, shipped discreetly from BC. Arrives fast, anywhere in Canada' },
  { k: 'Research use only', v: 'Supplied for analytical and laboratory work — not intended for human consumption' },
];

const DOSING = [
  { range: 'PPE', label: 'Always', note: 'Handle with gloves and eye protection in a ventilated space.' },
  { range: 'Store', label: 'Cool & dark', note: 'Keep sealed and away from light and moisture.' },
  { range: 'Measure', label: 'By mass', note: 'Use a calibrated analytical balance. Never estimate by eye.' },
  { range: 'Not for', label: 'Consumption', note: 'For analytical and laboratory use only.' },
];

const FALLBACK_TESTIMONIALS = [
  { q: "Batch numbers match the COA every time. That's all I ask for.", name: 'T.M.', role: 'Independent researcher, BC' },
  { q: "The 30 mg tablets give consistent results across protocols. Domestic shipping is a bonus.", name: 'J.K.', role: 'Lab technician, Ontario' },
  { q: "Finally a Canadian source that publishes real lab data. Straightforward and no hype.", name: 'A.R.', role: 'Harm reduction worker, Alberta' },
];

function NewsletterSignup() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      await fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    } catch {}
    setDone(true);
  };

  return (
    <section className="wrap" style={{ padding: '80px 32px' }}>
      <div className="card grid-2col-newsletter" style={{
        padding: 0, overflow: 'hidden', border: 'none',
        background: 'var(--forest)', color: 'var(--on-accent)',
      }}>
        <div style={{ padding: '48px 48px 50px' }}>
          <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--sage-soft)' }}>Exclusive offers</span>
          <h2 className="display" style={{ fontSize: 32, margin: '16px 0 12px', maxWidth: 420 }}>Stay in the loop</h2>
          <p style={{ fontSize: 15.5, lineHeight: 1.6, opacity: .82, maxWidth: 440, marginBottom: 28 }}>
            Get updates on new drops, product news, exclusive offers, and important announcements from 7ohyea.
          </p>
          {done ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 16, fontWeight: 600 }}>
              <span style={{ width: 30, height: 30, borderRadius: 99, background: 'rgba(255,255,255,.18)', display: 'grid', placeItems: 'center' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
              </span>
              You&apos;re subscribed — watch your inbox.
            </div>
          ) : (
            <form onSubmit={submit} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', maxWidth: 460 }}>
              <input
                type="email" required value={email} onChange={e => setEmail(e.target.value)}
                placeholder="Enter your email here"
                style={{ flex: 1, minWidth: 220, padding: '14px 18px', fontFamily: 'var(--sans)', fontSize: 15, border: 'none', borderRadius: 'var(--r-pill)', background: 'rgba(255,255,255,.14)', color: 'var(--on-accent)', outline: 'none' }}
              />
              <button type="submit" className="btn" style={{ background: 'var(--paper)', color: 'var(--forest)', fontWeight: 700 }}>Subscribe now</button>
            </form>
          )}
          <p style={{ fontSize: 12, opacity: .6, marginTop: 16 }}>No spam. Unsubscribe anytime.</p>
        </div>
        <div className="hide-mobile" style={{ position: 'relative', background: 'var(--forest-deep)', display: 'grid', placeItems: 'center' }}>
          <div className="ph t2" style={{ position: 'absolute', inset: 0, borderRadius: 0, width: '100%', height: '100%' }}>
            <div className="ph-mark"><span>7ohyea</span></div>
          </div>
        </div>
      </div>
    </section>
  );
}

function HomeFaq() {
  const [open, setOpen] = useState<number>(-1);
  const items = FAQ.slice(0, 6);
  return (
    <section className="wrap" style={{ padding: '80px 32px 20px' }}>
      <AnimateIn>
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <span className="eyebrow" style={{ marginBottom: 12, display: 'inline-block' }}>Questions</span>
          <h2 className="display" style={{ fontSize: 32 }}>Frequently asked</h2>
        </div>
      </AnimateIn>
      <div style={{ maxWidth: 760, margin: '0 auto' }}>
        {items.map((f, i) => (
          <div key={i} style={{ borderBottom: '1px solid var(--line)' }}>
            <button
              onClick={() => setOpen(open === i ? -1 : i)}
              style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '20px 0', textAlign: 'left', background: 'none' }}
            >
              <span style={{ fontSize: 16, fontWeight: 600 }}>{f.q}</span>
              <span style={{
                width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--line)',
                display: 'grid', placeItems: 'center', flexShrink: 0, fontSize: 18, color: 'var(--forest)',
                transform: open === i ? 'rotate(45deg)' : 'none', transition: 'transform .25s',
              }}>+</span>
            </button>
            <div style={{ maxHeight: open === i ? 400 : 0, overflow: 'hidden', transition: 'max-height .3s ease' }}>
              <p style={{ fontSize: 14.5, color: 'var(--ink-3)', lineHeight: 1.65, paddingBottom: 22, maxWidth: 640 }}>{f.a}</p>
            </div>
          </div>
        ))}
        <div style={{ textAlign: 'center', marginTop: 28 }}>
          <Link href="/learn#sec-faq" className="btn btn-ghost">See all FAQs →</Link>
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  const featured = PRODUCTS.filter(p => FEATURED_IDS.includes(p.id));
  const [eyebrow, setEyebrow] = useState('Research-grade · made & shipped in British Columbia');
  const [headline, setHeadline] = useState('7OH tablets for\nclinical research.');
  const [subtext, setSubtext] = useState('Research-grade, lab-tested 7-hydroxymitragynine in calibrated strengths for controlled studies and analytical work. Not intended for human consumption. Fast, domestic shipping from British Columbia.');
  const [testimonials, setTestimonials] = useState(FALLBACK_TESTIMONIALS);

  useEffect(() => {
    fetch('/api/content').then(r => r.json()).then(d => {
      if (d.content?.home_eyebrow) setEyebrow(d.content.home_eyebrow);
      if (d.content?.home_headline) setHeadline(d.content.home_headline);
      if (d.content?.home_subtext) setSubtext(d.content.home_subtext);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    fetch('/api/reviews?featured=true&limit=3')
      .then(r => r.json())
      .then(d => {
        if (d.reviews?.length >= 2) {
          setTestimonials(d.reviews.map((r: { comment: string; name: string; role?: string }) => ({ q: r.comment, name: r.name, role: r.role || '' })));
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="rise">
      {/* HERO */}
      <section style={{ position: 'relative', overflow: 'visible' }}>
        <div className="wrap" style={{ paddingTop: 36, paddingBottom: 64 }}>
          <div className="grid-hero">
            <div>
              <AnimateIn>
                <span className="eyebrow" style={{ marginBottom: 22 }}>{eyebrow}</span>
              </AnimateIn>
              <AnimateIn delay={1}>
                <h1 className="display" style={{ fontSize: 'clamp(2.8rem, 6vw, 5.2rem)', lineHeight: 1.04, marginBottom: 22 }}>
                  {headline.split('\n').map((line, i) =>
                    i === 1 ? (
                      <span key={i} className="serif-italic" style={{ display: 'block', fontSize: '0.96em' }}>{line}</span>
                    ) : (
                      <span key={i}>{line}{headline.includes('\n') && i === 0 && <br />}</span>
                    )
                  )}
                </h1>
              </AnimateIn>
              <AnimateIn delay={2}>
                <p style={{ fontSize: 18, lineHeight: 1.6, color: 'var(--ink-2)', maxWidth: 460, marginBottom: 30 }}>
                  {subtext}
                </p>
              </AnimateIn>
              <AnimateIn delay={3}>
                <div style={{ display: 'flex', gap: 12, marginBottom: 34, flexWrap: 'wrap' }}>
                  <Link href="/shop" className="btn btn-primary btn-lg">Shop the catalog</Link>
                  <Link href="/learn" className="btn btn-ghost btn-lg">About our 7OH</Link>
                </div>
              </AnimateIn>
              <div style={{ display: 'flex', gap: 26, flexWrap: 'wrap' }}>
                {[
                  { n: '100%', l: 'batches lab-tested' },
                  { n: '15–50 mg', l: 'calibrated tablet strengths' },
                  { n: 'BC', l: 'shipped domestically in Canada' },
                ].map(({ n, l }, i) => (
                  <AnimateIn key={l} delay={(i + 4) as 4 | 5}>
                    <div>
                      <div className="display" style={{ fontSize: 26, fontWeight: 700, color: 'var(--forest)' }}>{n}</div>
                      <div style={{ fontSize: 13, color: 'var(--ink-3)', maxWidth: 130 }}>{l}</div>
                    </div>
                  </AnimateIn>
                ))}
              </div>
            </div>
            <div className="hero-image-col" style={{ position: 'relative', marginRight: '-40px' }}>
              <div style={{ aspectRatio: '4/5', borderRadius: 'var(--r-xl)', boxShadow: 'var(--sh-3)', overflow: 'hidden', position: 'relative' }}>
                <Image src="/products/orange-50.webp" alt="Orange 50mg 7OH tablet" fill style={{ objectFit: 'cover' }} />
              </div>
              <div className="card" style={{
                position: 'absolute', bottom: -22, left: -26, padding: '16px 18px',
                display: 'flex', alignItems: 'center', gap: 13, boxShadow: 'var(--sh-2)', maxWidth: 250,
              }}>
                <div style={{ width: 42, height: 42, borderRadius: 12, background: 'var(--sage-tint)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                </div>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Lab-tested batches</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Verified purity · reference material</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Reassurance strip */}
        <div style={{ borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
          <div className="wrap grid-reassurance">
            {REASSURANCE.map((r, i) => (
              <div key={i} style={{ padding: '22px 22px 22px 0', borderLeft: i ? '1px solid var(--line-2)' : 'none', paddingLeft: i ? 22 : 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 4 }}>{r.k}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.45 }}>{r.v}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* POSITIONING */}
      <section className="wrap" style={{ padding: '80px 32px' }}>
        <div className="grid-2col-pos">
          <AnimateIn>
            <div className="card" style={{ padding: 38, background: 'var(--forest)', color: 'var(--on-accent)', border: 'none' }}>
              <h2 className="display" style={{ fontSize: 30, margin: '16px 0 14px', maxWidth: 360 }}>Reference material, not a product for people.</h2>
              <p style={{ fontSize: 15.5, lineHeight: 1.65, color: 'var(--on-accent)', opacity: .82, maxWidth: 420 }}>
                Our 7OH is supplied strictly for controlled laboratory environments — calibrated strengths, verified purity, and consistent reproducibility for method development and comparative studies. It is not for human consumption.
              </p>
              <div style={{ display: 'flex', gap: 10, marginTop: 26, flexWrap: 'wrap' }}>
                {['Research-grade purity', 'Lab-tested batches'].map(tag => (
                  <span key={tag} className="tag" style={{ background: 'rgba(255,255,255,.14)', color: 'var(--on-accent)' }}>{tag}</span>
                ))}
              </div>
            </div>
          </AnimateIn>
          <div style={{ display: 'grid', gridTemplateRows: '1fr 1fr', gap: 18 }}>
            {[
              { t: 'Every product carries its certificate', d: 'Tap the COA on any item to see the exact 7OH content and purity, matched to your batch number — not a generic sample.' },
              { t: 'Designed for reproducible results', d: 'Calibrated tablets give labs stable, reproducible alkaloid measurements across comparative studies and method development.' },
            ].map((b, i) => (
              <AnimateIn key={b.t} delay={(i + 1) as 1 | 2}>
                <div className="card card-hover" style={{ padding: 28, height: '100%' }}>
                  <h3 style={{ fontSize: 19, marginBottom: 8 }}>{b.t}</h3>
                  <p style={{ fontSize: 14.5, color: 'var(--ink-3)', lineHeight: 1.55 }}>{b.d}</p>
                </div>
              </AnimateIn>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURED PRODUCTS */}
      <section className="wrap" style={{ paddingBottom: 30 }}>
        <AnimateIn>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 28, gap: 20, flexWrap: 'wrap' }}>
            <div>
              <span className="eyebrow" style={{ marginBottom: 12 }}>Where most people start</span>
              <h2 className="display" style={{ fontSize: 32 }}>Considered picks</h2>
            </div>
            <Link href="/shop" className="btn btn-ghost">View all products →</Link>
          </div>
        </AnimateIn>
        <div className="grid-4col">
          {featured.map((p, i) => (
            <AnimateIn key={p.id} delay={(Math.min(i + 1, 5)) as 1 | 2 | 3 | 4 | 5}>
              <ProductCard p={p} href={`/product/${p.id}`} />
            </AnimateIn>
          ))}
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className="wrap" style={{ padding: '40px 32px 0' }}>
        <AnimateIn>
          <span className="eyebrow" style={{ marginBottom: 12 }}>What researchers say</span>
          <h2 className="display" style={{ fontSize: 28, marginBottom: 24 }}>Trusted by labs across Canada</h2>
        </AnimateIn>
        <div className="grid-3col-testimonials">
          {testimonials.map((t, i) => (
            <AnimateIn key={i} delay={(i + 1) as 1 | 2 | 3}>
              <div className="card card-hover" style={{ padding: 28, borderTop: '3px solid var(--forest)', display: 'flex', flexDirection: 'column', height: '100%' }}>
                <div style={{ fontSize: 48, color: 'var(--forest)', lineHeight: 1, marginBottom: 8 }}>&ldquo;</div>
                <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--ink-2)', flex: 1 }}>{t.q}</p>
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{t.name}</div>
                  <div style={{ color: 'var(--ink-3)', fontSize: 13 }}>{t.role}</div>
                </div>
              </div>
            </AnimateIn>
          ))}
        </div>
      </section>

      {/* DOSING TEASER */}
      <section className="wrap" style={{ padding: '70px 32px 10px' }}>
        <AnimateIn>
        <div className="card grid-2col-dosing" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '46px 44px' }}>
            <span className="eyebrow" style={{ marginBottom: 16 }}>Handling reference</span>
            <h2 className="display" style={{ fontSize: 30, marginBottom: 14 }}>Built for reproducible lab work.</h2>
            <p style={{ fontSize: 15.5, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 26, maxWidth: 420 }}>
              Calibrated 15 mg, 30 mg, and 50 mg tablets give labs stable, reproducible alkaloid measurements across comparative studies and method development. Always follow your institution&apos;s handling and safety protocols.
            </p>
            <Link href="/learn" className="btn btn-dark">Read handling &amp; purity notes</Link>
          </div>
          <div className="hide-mobile" style={{ background: 'var(--sage-tint)', padding: '40px 44px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
            {DOSING.map((d, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <span className="mono" style={{ width: 64, fontSize: 14, fontWeight: 700, color: 'var(--forest-deep)' }}>{d.range}</span>
                <div style={{ flex: 1, height: 8, borderRadius: 99, background: 'rgba(0,0,0,.08)', overflow: 'hidden' }}>
                  <div style={{ width: `${(i + 1) * 24}%`, height: '100%', background: i === 3 ? 'var(--warn)' : 'var(--forest)', borderRadius: 99 }} />
                </div>
                <span style={{ width: 92, fontSize: 13, fontWeight: 600, color: i === 3 ? 'var(--warn)' : 'var(--ink-2)' }}>{d.label}</span>
              </div>
            ))}
          </div>
        </div>
        </AnimateIn>
      </section>

      {/* FAQs live at the very bottom per IA brief */}
      <HomeFaq />

      <AnimateIn>
        <NewsletterSignup />
      </AnimateIn>
    </div>
  );
}
