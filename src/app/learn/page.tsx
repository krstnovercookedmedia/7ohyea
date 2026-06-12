'use client';

import { useState } from 'react';
import Link from 'next/link';
import { EDU, FAQ } from '@/lib/products';

function SecHead({ n, title, sub }: { n: string; title: string; sub: string }) {
  return (
    <div style={{ marginBottom: 26, maxWidth: 640 }}>
      <span className="mono" style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 700, letterSpacing: '0.08em' }}>{n}</span>
      <h2 className="display" style={{ fontSize: 30, margin: '8px 0 10px', letterSpacing: '-0.02em' }}>{title}</h2>
      <p style={{ fontSize: 15.5, color: 'var(--ink-3)', lineHeight: 1.55 }}>{sub}</p>
    </div>
  );
}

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
    <div className="rise">
      {/* Hero */}
      <section style={{ background: 'var(--forest)', color: 'var(--paper)' }}>
        <div className="wrap" style={{ padding: '60px 32px 56px' }}>
          <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--sage-soft)' }}>
            Handling & purity
          </span>
          <h1 className="display" style={{ fontSize: 'clamp(36px,4.5vw,54px)', lineHeight: 1.04, margin: '18px 0 18px', maxWidth: 640 }}>
            What 7OH is, and how to handle it responsibly.
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.6, color: '#d4ddcf', maxWidth: 560 }}>
            7-hydroxymitragynine is a potent alkaloid from Mitragyna speciosa, studied for its interaction with opioid receptors. It remains under research and is supplied here strictly for laboratory use — never for human consumption.
          </p>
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
            <a key={s.id} href={`#sec-${s.id}`} className="chip static" style={{ flexShrink: 0, textDecoration: 'none' }}>
              {s.label}
            </a>
          ))}
        </div>
      </div>

      <div className="wrap" style={{ padding: '56px 32px 0' }}>
        {/* HANDLING */}
        <section id="sec-dosing" style={{ scrollMarginTop: 130, marginBottom: 72 }}>
          <SecHead n="01" title="Handling — approach with care" sub="Use appropriate PPE, proper storage, and calibrated measurement for every interaction with this material." />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16 }}>
            {EDU.dosing.map((d, i) => (
              <div key={i} className="card" style={{ padding: 24, borderTop: '3px solid var(--forest)' }}>
                <div className="display" style={{ fontSize: 30, fontWeight: 700, color: 'var(--forest)' }}>{d.range}</div>
                <div style={{ fontSize: 14, fontWeight: 600, margin: '4px 0 8px' }}>{d.label}</div>
                <p style={{ fontSize: 13.5, color: 'var(--ink-3)', lineHeight: 1.5 }}>{d.note}</p>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 18, padding: '14px 18px', background: 'var(--warn-bg)', borderRadius: 'var(--r)', color: 'var(--warn)', fontSize: 13.5 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
              <path d="M12 2L2 20h20L12 2z" strokeLinejoin="round"/>
              <path d="M12 9v5M12 17h.01" strokeLinecap="round"/>
            </svg>
            For analytical and laboratory use only — never for human or animal consumption.
          </div>
        </section>

        {/* RULES */}
        <section id="sec-rules" style={{ scrollMarginTop: 130, marginBottom: 72 }}>
          <SecHead n="02" title="Six principles for responsible handling" sub="If your lab only follows a handful of guidelines, follow these." />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 18 }}>
            {EDU.rules.map((r, i) => (
              <div key={i} style={{ padding: '4px 0' }}>
                <span className="mono" style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 700 }}>{String(i + 1).padStart(2, '0')}</span>
                <h3 style={{ fontSize: 18, margin: '8px 0 8px' }}>{r.t}</h3>
                <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.55 }}>{r.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ALKALOIDS */}
        <section id="sec-alkaloids" style={{ scrollMarginTop: 130, marginBottom: 72 }}>
          <SecHead n="03" title="What's in our catalog" sub="Our tablets and powders are purified, standardized reference materials — not raw leaf. Every item states its concentration, and we never add mystery fillers." />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32, alignItems: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {EDU.alkaloids.map((a, i) => (
                <div key={i} className="card" style={{ padding: 20, display: 'flex', gap: 16, alignItems: 'center' }}>
                  <span className="display" style={{ fontSize: 22, fontWeight: 700, color: 'var(--forest)', width: 80, flexShrink: 0 }}>{a.pct}</span>
                  <div>
                    <div style={{ fontSize: 15.5, fontWeight: 600 }}>{a.name}</div>
                    <p style={{ fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.45, marginTop: 2 }}>{a.role}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="ph t3" style={{ aspectRatio: '4/3', borderRadius: 'var(--r-xl)' }}>
              <div className="ph-mark"><span>7ohyea</span></div>
              <span className="ph-label">tablet cross-section / purity assay</span>
            </div>
          </div>
        </section>

        {/* LABS */}
        <section id="sec-labs" style={{ scrollMarginTop: 130, marginBottom: 72 }}>
          <SecHead n="04" title="Every batch, on the record" sub="Pick a batch to see its certificate. The number on your packaging always matches a report here." />
          <div className="card" style={{ overflow: 'hidden' }}>
            <div style={{
              display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1fr 1fr .8fr',
              padding: '14px 22px', background: 'var(--paper-2)',
              fontSize: 12, fontFamily: 'var(--mono)', letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--ink-3)',
            }}>
              <span>Batch</span><span>Product</span><span>Purity</span><span>Metals</span><span>Microbial</span><span></span>
            </div>
            {EDU.coa.map((row, i) => (
              <div key={i} style={{
                display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1fr 1fr .8fr',
                padding: '16px 22px', borderTop: '1px solid var(--line-2)', fontSize: 14, alignItems: 'center',
              }}>
                <span className="mono" style={{ fontWeight: 700, color: 'var(--forest-deep)' }}>#{row.batch}</span>
                <span style={{ color: 'var(--ink-2)' }}>{row.product}</span>
                <span style={{ fontWeight: 600 }}>{row.mit}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--forest)', display: 'inline-block' }} />
                  {row.metals}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--forest)', display: 'inline-block' }} />
                  {row.micro}
                </span>
                <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'end' }}>COA</button>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="sec-faq" style={{ scrollMarginTop: 130, marginBottom: 40 }}>
          <SecHead n="05" title="Honest answers" sub="The questions we get asked most — including ones we can't answer the way you might hope." />
          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 40, alignItems: 'start' }}>
            <div>
              {FAQ.map((f, i) => (
                <div key={i} style={{ borderBottom: '1px solid var(--line)' }}>
                  <button
                    onClick={() => setOpenFaq(openFaq === i ? -1 : i)}
                    style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '20px 0', textAlign: 'left', background: 'none' }}
                  >
                    <span style={{ fontSize: 16.5, fontWeight: 600, color: 'var(--forest)' }}>{f.q}</span>
                    <span style={{ fontSize: 22, color: 'var(--forest)', transform: openFaq === i ? 'rotate(45deg)' : 'none', transition: 'transform .25s', flexShrink: 0 }}>+</span>
                  </button>
                  <div style={{ maxHeight: openFaq === i ? 300 : 0, overflow: 'hidden', transition: 'max-height .3s ease' }}>
                    <p style={{ fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.6, paddingBottom: 20, maxWidth: 560 }}>{f.a}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="card" style={{ padding: 28, background: 'var(--forest-darker)', color: 'var(--paper)', border: 'none', position: 'sticky', top: 130 }}>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 10, color: 'var(--sage-soft)' }}>Canadian support resources</h3>
              <p style={{ fontSize: 14, color: '#cdd7c9', lineHeight: 1.6, marginBottom: 18 }}>
                If you have concerns about substance use — yours or someone you care about — free, confidential support is available.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ padding: '12px 16px', background: 'rgba(255,255,255,.08)', borderRadius: 'var(--r-sm)' }}>
                  <div style={{ fontSize: 13, color: 'var(--sage-soft)' }}>Suicide Crisis Helpline (Canada)</div>
                  <div className="mono" style={{ fontSize: 16, fontWeight: 700 }}>Call or text 988</div>
                </div>
                <div style={{ padding: '12px 16px', background: 'rgba(255,255,255,.08)', borderRadius: 'var(--r-sm)' }}>
                  <div style={{ fontSize: 13, color: 'var(--sage-soft)' }}>Provincial health advice line</div>
                  <div className="mono" style={{ fontSize: 16, fontWeight: 700 }}>Dial 811</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* CTA */}
      <section className="wrap" style={{ padding: '20px 32px 0' }}>
        <div className="card" style={{ padding: '44px', textAlign: 'center', background: 'var(--sage-tint)', border: 'none' }}>
          <h2 className="display" style={{ fontSize: 30, marginBottom: 12 }}>Ready to order research materials?</h2>
          <p style={{ fontSize: 15.5, color: 'var(--ink-2)', marginBottom: 24, maxWidth: 460, margin: '0 auto 24px' }}>
            Browse our full catalog of calibrated 7OH tablets and reference powders.
          </p>
          <Link href="/shop" className="btn btn-primary btn-lg">Shop the catalog</Link>
        </div>
      </section>
    </div>
  );
}
