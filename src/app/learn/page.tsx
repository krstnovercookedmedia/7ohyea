'use client';

import { useState } from 'react';
import Link from 'next/link';
import AnimateIn from '@/components/AnimateIn';
import { EDU, FAQ } from '@/lib/products';

const SECTIONS = [
  { id: 'dosing', label: 'Handling' },
  { id: 'rules', label: 'Laboratory Use' },
  { id: 'alkaloids', label: "What's Inside" },
  { id: 'order', label: 'Before You Order' },
  { id: 'faq', label: 'FAQ' },
];


// "Before you order" — added 2026-12-13. Every line below restates a fact that
// is already on /shipping, /7oh-powder, /legality or the product pages; nothing
// here is new information. ⚠️ Testing claims follow the owner's record: the
// POWDER is sent to a third-party lab, the pressed tablets are not separately
// tested, and the powder's COA is sent by email on request (no per-batch COA).
// No prices, no stock, no delivery promise beyond the posted cutoff.
const BEFORE_YOU_ORDER = [
  { t: 'Ships within Canada', d: 'Orders ship tracked from British Columbia to Canadian addresses only. Shipping stays domestic, so there is no customs wait, no border fee and no USD exchange.' },
  { t: 'Tablets or powder', d: 'Tablets come in 15, 30, 50 and 80 mg and are pressed in British Columbia from third-party tested powder. Powder is sold by weight from 0.5 g.' },
  { t: 'What is tested', d: 'The powder is sent to a third-party lab. The tablets are pressed from that powder and are not tested separately. The powder\'s certificate of analysis is available by email on request.' },
  { t: 'Compare like with like', d: 'A powder price is for a weight and a tablet price is for one tablet, so check the weight or count next to a price before comparing.' },
  { t: 'Shipping and returns', d: 'Order by 2 PM PT on a business day for same-day dispatch. Your shipping cost is calculated from your address at checkout. Unopened items can be returned within 30 days.' },
  { t: 'Who can order', d: 'Customers must be 19 or older. Everything is sold for laboratory and research use only, not for human consumption.' },
];

const ORDER_FAQS = [
  { q: 'What should I check before ordering 7-OH in Canada?', a: 'Check that the seller ships within Canada, what the listed testing covers (powder or finished tablet), whether a price is per weight or per tablet, the dispatch cutoff and the return terms. Our legality page links the official sources for where 7-OH stands in Canada.' },
  { q: 'Do you ship across Canada?', a: 'Yes. Orders ship tracked from British Columbia to addresses across Canada. We do not ship outside Canada.' },
  { q: 'Is the powder lab-tested?', a: 'The powder is sent to a third-party lab for testing. You can ask us for its certificate of analysis by email. We do not ship a batch-specific certificate with every order, and the pressed tablets are not tested separately.' },
  { q: 'Can I return an order?', a: 'Unopened items can be returned within 30 days. Our shipping page has the details.' },
];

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
                The powders we press from are third-party tested. This page covers handling, alkaloid profiles and laboratory use.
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
              <span className="eyebrow" style={{ marginBottom: 12 }}>02 · Laboratory Use</span>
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

        {/* The TOLERANCE section was REMOVED 2026-11-28 (owner): it described
            receptor activity, escalation and "rest days" — consumption and dosing
            guidance that a research-use-only store must not give. The blog
            article it linked is left to the blog owner. */}
        {/* ALKALOIDS */}
        <section id="sec-alkaloids" style={{ scrollMarginTop: 130, marginBottom: 80 }}>
          <AnimateIn>
            <div style={{ marginBottom: 36 }}>
              <span className="eyebrow" style={{ marginBottom: 12 }}>03 · What&apos;s Inside</span>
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

        {/* BEFORE YOU ORDER */}
        <section id="sec-order" style={{ scrollMarginTop: 130, marginBottom: 80 }}>
          {/* ⚠️ The FAQPage schema is built from the SAME ORDER_FAQS array rendered below. */}
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: ORDER_FAQS.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
          }) }} />
          <AnimateIn>
            <div style={{ marginBottom: 36 }}>
              <span className="eyebrow" style={{ marginBottom: 12 }}>04 · Before You Order</span>
              <h2 className="display" style={{ fontSize: 'clamp(26px, 3.5vw, 38px)', fontWeight: 700, letterSpacing: '-0.025em' }}>
                What to check before you order.
              </h2>
            </div>
          </AnimateIn>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16, marginBottom: 40 }}>
            {BEFORE_YOU_ORDER.map(c => (
              <div key={c.t} className="card" style={{ padding: 22 }}>
                <h3 style={{ fontSize: 16.5, fontWeight: 700, marginBottom: 8 }}>{c.t}</h3>
                <p style={{ fontSize: 14.5, color: 'var(--ink-3)', lineHeight: 1.65, margin: 0 }}>{c.d}</p>
              </div>
            ))}
          </div>
          <div style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 22 }}>
            {ORDER_FAQS.map(f => (
              <div key={f.q}>
                <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>{f.q}</h3>
                <p style={{ fontSize: 15, color: 'var(--ink-2)', lineHeight: 1.7, margin: 0 }}>{f.a}</p>
              </div>
            ))}
          </div>
          <p style={{ fontSize: 15, color: 'var(--ink-2)', lineHeight: 1.7, marginTop: 24, maxWidth: 720 }}>
            More detail: <Link href="/shipping">shipping and returns</Link>, <Link href="/legality">legality in Canada</Link>,{' '}
            <Link href="/tablets-vs-powder">tablets vs powder</Link> and <Link href="/compare-7oh-suppliers">what to compare in a supplier</Link>.
          </p>
        </section>

        {/* FAQ */}
        <section id="sec-faq" style={{ scrollMarginTop: 130, marginBottom: 80 }}>
          <AnimateIn>
            <div style={{ marginBottom: 36 }}>
              <span className="eyebrow" style={{ marginBottom: 12 }}>05 · FAQ</span>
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
