'use client';

import { useState } from 'react';
import Link from 'next/link';
import { EDU, FAQ } from '@/lib/products';

const SECTIONS = [
  { id: 'dosing', label: 'Handling' },
  { id: 'rules', label: 'Responsible use' },
  { id: 'alkaloids', label: "What's inside" },
  { id: 'labs', label: 'Lab results' },
  { id: 'faq', label: 'FAQ' },
];

export default function LearnPage() {
  const [openFaq, setOpenFaq] = useState<number>(-1);

  return (
    <div>
      {/* Hero — editorial two-column, headline bleeds */}
      <section style={{
        background: 'var(--forest)',
        color: '#fff',
        overflow: 'hidden',
        position: 'relative',
        minHeight: 380,
      }}>
        {/* Background number watermark */}
        <div style={{
          position: 'absolute', right: -20, top: -40,
          fontFamily: 'var(--display)', fontSize: 'clamp(200px, 30vw, 340px)',
          fontWeight: 800, color: 'rgba(255,255,255,0.04)',
          lineHeight: 1, userSelect: 'none', pointerEvents: 'none',
          letterSpacing: '-0.04em',
        }}>7OH</div>

        <div className="wrap" style={{ padding: '72px 32px 64px', position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'end', gap: 40 }}>
            <div>
              <span style={{
                fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '0.18em',
                textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)',
                display: 'block', marginBottom: 20,
              }}>
                Handling & purity
              </span>
              <h1 className="display" style={{
                fontSize: 'clamp(42px, 6vw, 80px)',
                lineHeight: 0.95, margin: '0 0 28px',
                letterSpacing: '-0.03em', fontWeight: 800,
              }}>
                What 7OH is,<br />
                <span style={{ color: 'rgba(255,255,255,0.45)' }}>and how to handle it.</span>
              </h1>
              <p style={{ fontSize: 17, lineHeight: 1.6, color: 'rgba(255,255,255,0.65)', maxWidth: 500 }}>
                7-hydroxymitragynine is a potent alkaloid from Mitragyna speciosa, studied for its interaction with opioid receptors. Supplied here for laboratory use only.
              </p>
            </div>
            {/* Stat block — right side */}
            <div style={{
              display: 'flex', flexDirection: 'column', gap: 24,
              paddingBottom: 4, flexShrink: 0,
            }} className="hero-stats">
              {[
                { n: '100%', l: 'batches lab-tested' },
                { n: '15–50mg', l: 'calibrated range' },
                { n: 'BC', l: 'made in Canada' },
              ].map(s => (
                <div key={s.n} style={{ textAlign: 'right' }}>
                  <div className="display" style={{ fontSize: 28, fontWeight: 800, lineHeight: 1 }}>{s.n}</div>
                  <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', fontFamily: 'var(--mono)', letterSpacing: '0.06em', marginTop: 2 }}>{s.l}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Sticky subnav */}
      <div style={{
        position: 'sticky', top: 68, zIndex: 20,
        background: 'var(--subnav-bg)', backdropFilter: 'blur(10px)',
        borderBottom: '1px solid var(--line)',
      }}>
        <div className="wrap" style={{ display: 'flex', gap: 6, padding: '12px 32px', overflowX: 'auto' }}>
          {SECTIONS.map(s => (
            <a key={s.id} href={`#sec-${s.id}`} className="chip static" style={{ flexShrink: 0, textDecoration: 'none' }}>{s.label}</a>
          ))}
        </div>
      </div>

      <div className="wrap" style={{ padding: '72px 32px 0' }}>

        {/* HANDLING — asymmetric grid, not uniform boxes */}
        <section id="sec-dosing" style={{ scrollMarginTop: 130, marginBottom: 96 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, marginBottom: 48 }}>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-4)', letterSpacing: '0.1em' }}>01</span>
            <h2 className="display" style={{ fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 800, letterSpacing: '-0.025em', margin: 0 }}>
              Approach with care.
            </h2>
          </div>

          {/* First card spans full width — featured */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 2, marginBottom: 2 }}>
            {EDU.dosing.map((d, i) => (
              <div key={i} style={{
                padding: i === 0 ? '40px 36px' : '28px 24px',
                background: i === 0 ? 'var(--forest)' : 'var(--card)',
                color: i === 0 ? '#fff' : 'var(--ink)',
              }}>
                <div className="display" style={{
                  fontSize: i === 0 ? 52 : 36, fontWeight: 800,
                  color: i === 0 ? '#fff' : 'var(--forest)',
                  lineHeight: 1, marginBottom: 12,
                }}>
                  {d.range}
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, letterSpacing: '0.02em', textTransform: 'uppercase', opacity: i === 0 ? 0.7 : 1 }}>
                  {d.label}
                </div>
                <p style={{ fontSize: 13.5, lineHeight: 1.55, opacity: 0.65 }}>{d.note}</p>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 16, padding: '14px 18px', background: 'var(--warn-bg)', borderRadius: 'var(--r)', color: 'var(--warn)', fontSize: 13.5 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
              <path d="M12 2L2 20h20L12 2z" strokeLinejoin="round"/>
              <path d="M12 9v5M12 17h.01" strokeLinecap="round"/>
            </svg>
            For analytical and laboratory use only — never for human or animal consumption.
          </div>
        </section>

        {/* RULES — editorial numbered list, no boxes */}
        <section id="sec-rules" style={{ scrollMarginTop: 130, marginBottom: 96 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, marginBottom: 48 }}>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-4)', letterSpacing: '0.1em' }}>02</span>
            <h2 className="display" style={{ fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 800, letterSpacing: '-0.025em', margin: 0 }}>
              Six principles.
            </h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0 64px' }}>
            {EDU.rules.map((r, i) => (
              <div key={i} style={{
                padding: '32px 0',
                borderTop: '1px solid var(--line)',
                display: 'grid', gridTemplateColumns: '48px 1fr', gap: 20, alignItems: 'start',
              }}>
                <span className="display" style={{
                  fontSize: 48, fontWeight: 800, lineHeight: 0.9,
                  color: 'var(--line)', letterSpacing: '-0.04em',
                }}>
                  {String(i + 1)}
                </span>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 8px' }}>{r.t}</h3>
                  <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, margin: 0 }}>{r.d}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ALKALOIDS */}
        <section id="sec-alkaloids" style={{ scrollMarginTop: 130, marginBottom: 96 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, marginBottom: 48 }}>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-4)', letterSpacing: '0.1em' }}>03</span>
            <h2 className="display" style={{ fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 800, letterSpacing: '-0.025em', margin: 0 }}>
              What&apos;s in our catalog.
            </h2>
          </div>
          <p style={{ fontSize: 16, color: 'var(--ink-3)', maxWidth: 560, marginBottom: 40, lineHeight: 1.6 }}>
            Purified, standardized reference materials — not raw leaf. Every item states its concentration. No mystery fillers.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {EDU.alkaloids.map((a, i) => (
              <div key={i} style={{
                display: 'grid', gridTemplateColumns: '120px 1fr',
                padding: '24px 0', borderTop: '1px solid var(--line)',
                alignItems: 'center', gap: 32,
              }}>
                <span className="display" style={{ fontSize: 36, fontWeight: 800, color: 'var(--forest)', lineHeight: 1 }}>{a.pct}</span>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>{a.name}</div>
                  <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.5, margin: 0 }}>{a.role}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* LABS */}
        <section id="sec-labs" style={{ scrollMarginTop: 130, marginBottom: 96 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, marginBottom: 48 }}>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-4)', letterSpacing: '0.1em' }}>04</span>
            <h2 className="display" style={{ fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 800, letterSpacing: '-0.025em', margin: 0 }}>
              Every batch, on the record.
            </h2>
          </div>
          <p style={{ fontSize: 16, color: 'var(--ink-3)', maxWidth: 560, marginBottom: 40, lineHeight: 1.6 }}>
            The number on your packaging always matches a report here.
          </p>
          <div className="card" style={{ overflow: 'hidden' }}>
            <div style={{
              display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1fr 1fr .8fr',
              padding: '14px 22px', background: 'var(--paper-2)',
              fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-4)',
            }}>
              <span>Batch</span><span>Product</span><span>Purity</span><span>Metals</span><span>Microbial</span><span></span>
            </div>
            {EDU.coa.map((row, i) => (
              <div key={i} style={{
                display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1fr 1fr .8fr',
                padding: '18px 22px', borderTop: '1px solid var(--line-2)', fontSize: 14, alignItems: 'center',
              }}>
                <span className="mono" style={{ fontWeight: 700, color: 'var(--forest)' }}>#{row.batch}</span>
                <span style={{ color: 'var(--ink-2)' }}>{row.product}</span>
                <span style={{ fontWeight: 600 }}>{row.mit}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--forest)', display: 'inline-block', flexShrink: 0 }} />{row.metals}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--forest)', display: 'inline-block', flexShrink: 0 }} />{row.micro}
                </span>
                <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'end' }}>COA</button>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="sec-faq" style={{ scrollMarginTop: 130, marginBottom: 40 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, marginBottom: 48 }}>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-4)', letterSpacing: '0.1em' }}>05</span>
            <h2 className="display" style={{ fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 800, letterSpacing: '-0.025em', margin: 0 }}>
              Honest answers.
            </h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 56, alignItems: 'start' }}>
            <div>
              {FAQ.map((f, i) => (
                <div key={i} style={{ borderBottom: '1px solid var(--line)' }}>
                  <button
                    onClick={() => setOpenFaq(openFaq === i ? -1 : i)}
                    style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '22px 0', textAlign: 'left', background: 'none' }}
                  >
                    <span style={{ fontSize: 16, fontWeight: 600 }}>{f.q}</span>
                    <span style={{
                      width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--line)',
                      display: 'grid', placeItems: 'center', flexShrink: 0,
                      fontSize: 18, color: 'var(--forest)',
                      transform: openFaq === i ? 'rotate(45deg)' : 'none', transition: 'transform .25s',
                    }}>+</span>
                  </button>
                  <div style={{ maxHeight: openFaq === i ? 400 : 0, overflow: 'hidden', transition: 'max-height .3s ease' }}>
                    <p style={{ fontSize: 14.5, color: 'var(--ink-3)', lineHeight: 1.65, paddingBottom: 24, maxWidth: 520 }}>{f.a}</p>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ position: 'sticky', top: 130 }}>
              <div style={{ padding: '32px', background: 'var(--card)', borderRadius: 'var(--r-lg)', border: '1px solid var(--line)' }}>
                <h3 className="display" style={{ fontSize: 20, marginBottom: 10 }}>Canadian support</h3>
                <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, marginBottom: 20 }}>
                  Free, confidential support available 24/7.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    { l: 'Crisis Helpline', n: 'Call or text 988' },
                    { l: 'Health advice line', n: 'Dial 811' },
                  ].map(s => (
                    <div key={s.n} style={{ padding: '14px 18px', background: 'var(--paper-2)', borderRadius: 'var(--r-sm)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{s.l}</span>
                      <span className="mono" style={{ fontSize: 15, fontWeight: 700, color: 'var(--forest)' }}>{s.n}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* CTA — full bleed */}
      <section style={{ marginTop: 80, background: 'var(--forest)', padding: '80px 32px' }}>
        <div className="wrap" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 32 }}>
          <div>
            <h2 className="display" style={{ fontSize: 'clamp(28px, 4vw, 48px)', color: '#fff', margin: '0 0 12px', letterSpacing: '-0.025em', fontWeight: 800 }}>
              Ready to order?
            </h2>
            <p style={{ fontSize: 16, color: 'rgba(255,255,255,0.6)', margin: 0 }}>Calibrated 7OH tablets and reference powders. Ships from BC.</p>
          </div>
          <Link href="/shop" className="btn btn-lg" style={{ background: 'var(--amber-vivid)', color: '#fff', flexShrink: 0, fontSize: 16, padding: '14px 32px' }}>
            Shop the catalog →
          </Link>
        </div>
      </section>

      <style>{`
        @media (max-width: 768px) {
          .hero-stats { display: none !important; }
        }
        @media (max-width: 640px) {
          #sec-rules > div:last-child { grid-template-columns: 1fr !important; }
          #sec-faq > div:last-child { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
