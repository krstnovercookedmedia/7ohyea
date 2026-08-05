import Link from 'next/link';

const SHIPPING_OPTIONS = [
  { t: 'Standard', d: 'Canada-wide · 2–4 business days', p: 'Calculated at checkout' },
  { t: 'Express', d: 'Canada-wide · 1–2 business days', p: 'Calculated at checkout' },
  { t: 'Local: British Columbia', d: 'Often next-day within BC', p: 'Calculated at checkout' },
];

const SHIPPING_FAQS = [
  { q: 'Where do you ship from and to?', a: 'All orders are processed and shipped domestically from British Columbia, within Canada. Domestic fulfillment keeps delivery fast and avoids border fees and USD exchange.' },
  { q: 'How is my order packaged?', a: 'Materials are packaged discreetly and labelled with batch information for your records. An itemized receipt is included.' },
  { q: 'When does it ship?', a: 'Orders placed on a business day are typically processed the same or next business day from British Columbia. Tracking is emailed once your order ships.' },
  { q: 'What is your return policy?', a: "Because these are research materials, opened items can't be returned. Unopened items in original packaging may be returned within 30 days, less shipping. Damaged or incorrect orders are replaced. Contact us within 7 days." },
  { q: 'Who can order?', a: 'Products are sold for laboratory and research use only. By ordering you confirm the material is for research purposes, will be handled appropriately, and is legal to possess where you are.' },
];

export default function ShippingPage() {
  return (
    <div className="rise">
      {/* Hero */}
      <section style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
        <div className="wrap" style={{ padding: '48px 32px 44px' }}>
          <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--forest)' }}>Shipping &amp; returns</span>
          <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: '16px 0 0', maxWidth: 720 }}>
            Ships fast from within Canada.
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.6, color: 'var(--ink-3)', maxWidth: 560, marginTop: 16 }}>
            All orders are processed and shipped from British Columbia for fast, dependable domestic delivery, with no border fees, no USD exchange, and no month-long customs waits.
          </p>
        </div>
      </section>

      <section className="wrap" style={{ padding: '52px 32px 0' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          {SHIPPING_OPTIONS.map((s, i) => (
            <div key={i} className="card" style={{ padding: 26 }}>
              <h3 style={{ fontSize: 18, marginBottom: 6 }}>{s.t}</h3>
              <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 14 }}>{s.d}</p>
              <span className="tag tag-lab">{s.p}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: '48px 32px 0', maxWidth: 820 }}>
        <div style={{ marginBottom: 26, maxWidth: 640 }}>
          <span className="mono" style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 700, letterSpacing: '0.08em' }}>—</span>
          <h2 className="display" style={{ fontSize: 30, margin: '8px 0 10px' }}>The details</h2>
          <p style={{ fontSize: 15.5, color: 'var(--ink-3)', lineHeight: 1.55 }}>Everything else you might want to know before ordering.</p>
        </div>
        <div>
          {SHIPPING_FAQS.map((f, i) => (
            <div key={i} style={{ borderBottom: '1px solid var(--line)', padding: '20px 0' }}>
              <h3 style={{ fontSize: 17, marginBottom: 8 }}>{f.q}</h3>
              <p style={{ fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.6, maxWidth: 640 }}>{f.a}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: '64px 32px 0' }}>
        <div className="card" style={{ padding: '44px', textAlign: 'center', background: 'var(--sage-tint)', border: 'none' }}>
          <h2 className="display" style={{ fontSize: 28, marginBottom: 10 }}>Questions before you start?</h2>
          <p style={{ fontSize: 15, color: 'var(--ink-2)', marginBottom: 22, maxWidth: 440, margin: '0 auto 22px' }}>Read the handling guide, or reach out. We&apos;d rather you ask than guess.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/learn" className="btn btn-primary">Handling guide</Link>
            <Link href="/contact" className="btn btn-ghost">Contact us</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
