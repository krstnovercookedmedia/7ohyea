'use client';

import { useState } from 'react';
import Link from 'next/link';
import AnimateIn from '@/components/AnimateIn';
import { EDU, FAQ, PRODUCTS, coaSourcesFor } from '@/lib/products';
import { SITE } from '@/config/site';

const SECTIONS = [
  { id: 'dosing', label: 'Handling' },
  { id: 'rules', label: 'Responsible Use' },
  { id: 'tolerance', label: 'Tolerance' },
  { id: 'alkaloids', label: "What's Inside" },
  { id: 'labs', label: 'Lab Results' },
  { id: 'faq', label: 'FAQ' },
];

/**
 * The COA links for a row — one per certificate that covers the product.
 *
 * 🔴 The certificate belongs to the POWDER a product is pressed from, not to
 * the finished tablet — see the note at the top of src/app/page.tsx. So these
 * open that powder's Lab report rather than asking for a certificate that does
 * not describe the tablet.
 *
 * ⚠️ A full-spectrum tablet carries TWO materials and therefore two
 * certificates, so this returns a list rather than one href. A single link on a
 * two-compound tablet covers half of what is in it — a quieter version of the
 * same problem as claiming the tablet itself was tested.
 *
 * Falls back to one email request when a product has no mapped source. That is
 * the honest outcome, not a broken one: pointing at a certificate for material
 * a product is not made from would be worse than asking someone to write in.
 */
function coaLinks(id?: string): { href: string; label: string; title: string }[] {
  const sources = id ? coaSourcesFor(id) : [];
  if (!sources.length) {
    return [{
      href: `mailto:${SITE.contactEmail}?subject=COA Request`,
      label: 'COA',
      title: 'Request COA by email',
    }];
  }
  // Labelled by compound only when there is more than one — two buttons both
  // reading "COA" would be a coin flip, and one reading "COA · 7OH" on a
  // single-compound tablet is noise.
  const byId = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
  return sources.map(src => ({
    href: `/product/${src}#lab`,
    label: sources.length > 1 ? `COA · ${compoundOf(src)}` : 'COA',
    title: `Lab report for the ${byId[src]?.name ?? src} it is pressed from`,
  }));
}

/** Short compound label for a powder id, for the two-certificate case. */
function compoundOf(id: string): string {
  if (id.includes('sr17018')) return 'SR17018';
  if (id.includes('mit')) return 'MIT';
  return '7OH';
}

export default function LearnPage() {
  const [openFaq, setOpenFaq] = useState<number>(-1);

  return (
    <div className="rise">
      {/* Header band — matches shop/about style */}
      <section style={{ background: 'var(--card)', borderBottom: '1px solid var(--line)' }}>
        <div className="wrap" style={{ padding: '48px 32px 44px' }}>
          <AnimateIn>
            <span className="eyebrow" style={{ marginBottom: 14 }}>Handling &amp; Purity</span>
          </AnimateIn>
          <AnimateIn delay={1}>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap' }}>
              <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: 0, maxWidth: 620 }}>
                What 7OH is, and how to handle it safely.
              </h1>
              <p style={{ fontSize: 14.5, color: 'var(--ink-3)', maxWidth: 280, lineHeight: 1.6, flexShrink: 0 }}>
                The powders we press from are third-party tested. This page covers handling, alkaloid profiles, and our COA archive.
              </p>
            </div>
          </AnimateIn>
        </div>
      </section>

      {/* Sticky subnav */}
      <div style={{
        position: 'sticky', top: 68, zIndex: 20,
        background: 'var(--subnav-bg)', backdropFilter: 'blur(10px)',
        borderBottom: '1px solid var(--line)',
      }}>
        <div className="wrap" style={{ display: 'flex', gap: 6, padding: '10px 32px', overflowX: 'auto' }}>
          {SECTIONS.map(s => (
            <a key={s.id} href={`#sec-${s.id}`} className="chip static" style={{ flexShrink: 0, textDecoration: 'none' }}>{s.label}</a>
          ))}
        </div>
      </div>

      <div className="wrap" style={{ padding: '64px 32px 0' }}>

        {/* HANDLING */}
        <section id="sec-dosing" style={{ scrollMarginTop: 130, marginBottom: 80 }}>
          <AnimateIn>
            <div style={{ marginBottom: 36 }}>
              <span className="eyebrow" style={{ marginBottom: 12 }}>01 · Handling</span>
              <h2 className="display" style={{ fontSize: 'clamp(26px, 3.5vw, 38px)', fontWeight: 700, letterSpacing: '-0.025em' }}>
                Approach with care.
              </h2>
            </div>
          </AnimateIn>

          <div className="grid-4col learn-handling-grid" style={{ gap: 12, marginBottom: 16 }}>
            {EDU.dosing.map((d, i) => (
              <AnimateIn key={i} delay={(i + 1) as 1 | 2 | 3 | 4}>
              <div className="card card-hover" style={{
                padding: '28px 24px',
                borderTop: `3px solid ${i === 0 ? 'var(--forest)' : 'var(--line)'}`,
                height: '100%',
              }}>
                <div className="display" style={{
                  fontSize: 32, fontWeight: 800,
                  color: 'var(--forest)', lineHeight: 1, marginBottom: 10,
                }}>
                  {d.range}
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>
                  {d.label}
                </div>
                <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-3)' }}>{d.note}</p>
              </div>
              </AnimateIn>
            ))}
          </div>

          <div style={{
            display: 'flex', gap: 10, alignItems: 'center',
            padding: '14px 18px', background: 'var(--warn-bg)',
            borderRadius: 'var(--r)', color: 'var(--warn)', fontSize: 13.5,
          }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
              <path d="M12 2L2 20h20L12 2z" strokeLinejoin="round"/>
              <path d="M12 9v5M12 17h.01" strokeLinecap="round"/>
            </svg>
            For analytical and laboratory use only, never for human or animal consumption.
          </div>
        </section>

        {/* RULES */}
        <section id="sec-rules" style={{ scrollMarginTop: 130, marginBottom: 80 }}>
          <AnimateIn>
            <div style={{ marginBottom: 36 }}>
              <span className="eyebrow" style={{ marginBottom: 12 }}>02 · Responsible Use</span>
              <h2 className="display" style={{ fontSize: 'clamp(26px, 3.5vw, 38px)', fontWeight: 700, letterSpacing: '-0.025em' }}>
                Six principles.
              </h2>
            </div>
          </AnimateIn>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 56px' }}>
            {EDU.rules.map((r, i) => (
              <div key={i} style={{
                padding: '28px 0',
                borderTop: '1px solid var(--line)',
                display: 'grid', gridTemplateColumns: '40px 1fr', gap: 20, alignItems: 'start',
              }}>
                <span className="display" style={{
                  fontSize: 40, fontWeight: 800, lineHeight: 0.9,
                  color: 'var(--line)', letterSpacing: '-0.04em',
                }}>
                  {String(i + 1)}
                </span>
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 6px' }}>{r.t}</h3>
                  <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, margin: 0 }}>{r.d}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* TOLERANCE — the doubt daily and long-term users actually have, and the
            one the six principles above never touch. It was covered only in a
            blog article, which is the wrong place for the people most affected:
            they are not browsing posts, they are deciding whether this is
            sustainable. Stated in the same register the article uses — mechanism
            and what is reported — rather than as a dosing protocol, which this
            page has no business issuing. */}
        <section id="sec-tolerance" style={{ scrollMarginTop: 130, marginBottom: 80 }}>
          <AnimateIn>
            <div style={{ marginBottom: 36 }}>
              <span className="eyebrow" style={{ marginBottom: 12 }}>03 · Tolerance</span>
              <h2 className="display" style={{ fontSize: 'clamp(26px, 3.5vw, 38px)', fontWeight: 700, letterSpacing: '-0.025em' }}>
                It builds, and it is predictable.
              </h2>
            </div>
          </AnimateIn>
          {/* Fixed two columns on desktop rather than auto-fit. With
              minmax(260px, 1fr) all four cards fitted on one row at desktop
              widths, which made a set of four related points read as a single
              band of small print. */}
          <div className="learn-tolerance-grid">
            {[
              {
                t: 'Why it happens',
                d: '7-hydroxymitragynine acts primarily at mu-opioid receptors. Repeated activation makes those receptors less responsive, so the same amount produces less effect over time. That is ordinary receptor adaptation, not a fault in the material or a failure of willpower.',
              },
              {
                t: 'Daily use accelerates it',
                d: 'The pattern reported most often is escalation: what worked a fortnight ago stops working, so the amount goes up, and the baseline shifts again. Frequency drives this more than quantity does.',
              },
              {
                t: 'Rest days are the reset',
                d: 'A day without the compound lets receptor sensitivity recover. People who keep gaps in their schedule report needing less overall than people who do not.',
              },
              {
                t: 'Needing more is the signal',
                d: 'A rising requirement for the same result is tolerance showing itself. It is a reason to add rest days rather than to increase the amount.',
              },
            ].map((r, i) => (
              <div key={i} style={{
                padding: '28px 0',
                borderTop: '1px solid var(--line)',
                display: 'grid', gridTemplateColumns: '40px 1fr', gap: 20, alignItems: 'start',
              }}>
                <span className="display" style={{ fontSize: 40, fontWeight: 800, lineHeight: 0.9, color: 'var(--line)', letterSpacing: '-0.04em' }}>
                  {String(i + 1)}
                </span>
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 6px' }}>{r.t}</h3>
                  <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, margin: 0 }}>{r.d}</p>
                </div>
              </div>
            ))}
          </div>
          <p style={{ fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.7, marginTop: 28 }}>
            Longer read:{' '}
            <Link href="/blog/tolerance" style={{ color: 'var(--forest)', fontWeight: 600 }}>
              how tolerance builds, and what rest days actually do
            </Link>
            . If discomfort on days off is the reason a gap feels impossible, that is worth
            raising with a doctor rather than managing by adjusting the amount.
          </p>
        </section>

        {/* ALKALOIDS */}
        <section id="sec-alkaloids" style={{ scrollMarginTop: 130, marginBottom: 80 }}>
          <AnimateIn>
            <div style={{ marginBottom: 36 }}>
              <span className="eyebrow" style={{ marginBottom: 12 }}>04 · What&apos;s Inside</span>
              <h2 className="display" style={{ fontSize: 'clamp(26px, 3.5vw, 38px)', fontWeight: 700, letterSpacing: '-0.025em' }}>
                What&apos;s in our catalog.
              </h2>
            </div>
            <p style={{ fontSize: 16, color: 'var(--ink-3)', maxWidth: 560, marginBottom: 32, lineHeight: 1.6 }}>
              Purified, standardized reference materials, not raw leaf. Every item states its concentration. No mystery fillers.
            </p>
          </AnimateIn>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {EDU.alkaloids.map((a, i) => (
              <AnimateIn key={i} delay={(i % 4) as 0 | 1 | 2 | 3}>
              <div style={{
                display: 'grid', gridTemplateColumns: '100px 1fr',
                padding: '22px 0', borderTop: '1px solid var(--line)',
                alignItems: 'center', gap: 28,
              }}>
                <span className="display" style={{ fontSize: 32, fontWeight: 800, color: 'var(--forest)', lineHeight: 1 }}>{a.pct}</span>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 3 }}>{a.name}</div>
                  <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.5, margin: 0 }}>{a.role}</p>
                </div>
              </div>
              </AnimateIn>
            ))}
          </div>
        </section>

        {/* LABS */}
        <section id="sec-labs" style={{ scrollMarginTop: 130, marginBottom: 80 }}>
          <AnimateIn>
            <div style={{ marginBottom: 36 }}>
              <span className="eyebrow" style={{ marginBottom: 12 }}>05 · Lab Results</span>
              <h2 className="display" style={{ fontSize: 'clamp(26px, 3.5vw, 38px)', fontWeight: 700, letterSpacing: '-0.025em' }}>
                The input material, on the record.
              </h2>
            </div>
            {/* 🔴 Was "Every batch, on the record" over "The number on your
                packaging always matches a report here." Both described a
                finished-tablet test that does not happen — see the note at the
                top of src/app/page.tsx. These reports are for the powder each
                product is pressed from. */}
            <p style={{ fontSize: 16, color: 'var(--ink-3)', maxWidth: 560, marginBottom: 32, lineHeight: 1.6 }}>
              These are the lab reports for the powders our tablets are pressed from, tested before
              production. The tablets themselves are not separately tested.
            </p>
          </AnimateIn>
          <div className="hide-mobile" style={{ overflowX: 'auto', borderRadius: 'var(--r)', border: '1px solid var(--line)' }}>
            <div style={{ minWidth: 540 }}>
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
                  background: 'var(--card)',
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
                  <span style={{ justifySelf: 'end', display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {coaLinks(row.id).map(l => (
                      <a key={l.href} href={l.href} className="btn btn-ghost btn-sm" title={l.title}>{l.label}</a>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Mobile: stacked cards instead of the wide, scrolling table */}
          <div className="coa-cards">
            {EDU.coa.map((row, i) => (
              <div key={i} className="coa-card">
                <div className="coa-card-top">
                  <span className="mono" style={{ fontWeight: 700, color: 'var(--forest)', fontSize: 14 }}>#{row.batch}</span>
                  <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                    {coaLinks(row.id).map(l => (
                      <a key={l.href} href={l.href} className="btn btn-ghost btn-sm" title={l.title}>{l.label}</a>
                    ))}
                  </span>
                </div>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)', marginBottom: 12 }}>{row.product}</div>
                <div className="coa-card-facts">
                  <div><span className="coa-k">Purity</span><span className="coa-v">{row.mit}</span></div>
                  <div><span className="coa-k">Metals</span><span className="coa-v"><span className="coa-dot" />{row.metals}</span></div>
                  <div><span className="coa-k">Microbial</span><span className="coa-v"><span className="coa-dot" />{row.micro}</span></div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="sec-faq" style={{ scrollMarginTop: 130, marginBottom: 80 }}>
          <AnimateIn>
            <div style={{ marginBottom: 36 }}>
              <span className="eyebrow" style={{ marginBottom: 12 }}>06 · FAQ</span>
              <h2 className="display" style={{ fontSize: 'clamp(26px, 3.5vw, 38px)', fontWeight: 700, letterSpacing: '-0.025em' }}>
                Honest answers.
              </h2>
            </div>
          </AnimateIn>
          <div className="learn-faq-grid" style={{ display: 'grid', alignItems: 'start' }}>
            <div>
              {FAQ.map((f, i) => (
                <div key={i} style={{ borderBottom: '1px solid var(--line)' }}>
                  <button
                    onClick={() => setOpenFaq(openFaq === i ? -1 : i)}
                    style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '20px 0', textAlign: 'left', background: 'none' }}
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
              <div className="card" style={{ padding: 28, borderTop: '3px solid var(--forest)' }}>
                <h3 className="display" style={{ fontSize: 20, marginBottom: 10 }}>Canadian support</h3>
                <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, marginBottom: 20 }}>
                  Free, confidential support available 24/7.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
              <div style={{ marginTop: 16 }}>
                <Link href="/shop" className="btn btn-primary btn-block" style={{ textAlign: 'center' }}>
                  Shop the catalog →
                </Link>
              </div>
            </div>
          </div>
        </section>

      </div>

      {/* Bottom spacer */}
      <div style={{ height: 80 }} />

      <style>{`
        @media (max-width: 640px) {
          #sec-rules > div:last-child { grid-template-columns: 1fr !important; gap: 0 !important; }
          #sec-faq > div:last-child { grid-template-columns: 1fr !important; }
          #sec-alkaloids > div:last-child > div { grid-template-columns: 80px 1fr !important; gap: 16px !important; }
        }
      `}</style>
    </div>
  );
}
