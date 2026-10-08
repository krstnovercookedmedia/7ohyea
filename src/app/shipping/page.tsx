import Link from 'next/link';
import { SITE } from '@/config/site';

import type { Metadata } from 'next';
import { OG_IMAGE } from '@/lib/seo';

// Bare title: the root layout appends ' — 7OHYEA' via its template.
export const metadata: Metadata = {
  title: 'Shipping & Returns in Canada',
  description:
    "Tracked shipping across Canada, calculated from your address at checkout and dispatched from British Columbia. Order by 2:00 PM PT for same-day dispatch. Unopened items returnable within 30 days; damaged orders replaced.",
  alternates: { canonical: '/shipping' },
  openGraph: {
    title: 'Shipping & Returns — 7OHYEA',
    description:
      "Tracked shipping across Canada, calculated from your address at checkout and dispatched from British Columbia. Order by 2:00 PM PT for same-day dispatch. Unopened items returnable within 30 days; damaged orders replaced.",
    url: '/shipping',
    type: 'website',
    // Next REPLACES the root layout's openGraph rather than merging it, so a
    // page that omits this shares with no image card at all. See seo.ts.
    images: [OG_IMAGE],
  },
};


// What checkout actually does, not a service menu, and no figure quoted.
//
// This block has been wrong twice in opposite directions. It first advertised
// three tiers — Standard 2–4 days, Express 1–2, a BC local rate — none of which
// ever existed. That was replaced with "flat $12, free over $300", which matched
// the code at the time. Both are now gone: there is no free-shipping threshold
// (removed 2026-08-29), and the owner reports real charges of roughly $15–20
// once an address is entered, which the flat $12 does not describe either.
//
// So the cards name no price at all. "Calculated from your address at checkout"
// is true whether the flat fallback applies or a live carrier rate does, which
// means this copy cannot go stale the day carrier keys are added — the failure
// that produced both previous versions.
const SHIPPING_FACTS = [
  {
    t: 'Calculated at checkout',
    d: 'Your rate is worked out from your address, and shown in the order summary before you pay.',
    p: 'Canada-wide',
  },
  {
    t: 'Ships from British Columbia',
    d: 'Domestic fulfillment, so no border fees, no USD exchange and no customs wait.',
    p: 'Tracked on every order',
  },
  {
    t: `Order by ${SITE.shipping.cutoffLabel}`,
    d: 'Orders placed before the cutoff on a business day are dispatched the same day.',
    p: 'Monday to Friday',
  },
];

const SHIPPING_FAQS = [
  // Deliberately names no figure. Any number printed here is a promise the
  // checkout has to keep, and the last two both stopped being true.
  { q: 'How much is shipping?', a: 'Shipping is calculated from your delivery address at checkout, and the exact amount is shown in your order summary before you pay. Where more than one carrier service is available to your postal code you will see the options and can choose between them. Every order ships tracked from within Canada.' },
  { q: 'Where do you ship from and to?', a: 'All orders are processed and shipped domestically from British Columbia, within Canada. Domestic fulfillment keeps delivery fast and avoids border fees and USD exchange.' },
  { q: 'What does the package look like?', a: 'A plain black mailer with nothing on the outside but the shipping label — no branding, no product names, and nothing indicating what is inside. The batch label and an itemized receipt are inside the package, not on it.' },
  { q: 'Will anyone be able to tell what it is?', a: 'Not from the outside. The exterior carries only the delivery address and the carrier\u2019s own barcode. Nobody handling it in transit sees a product name.' },
  // 🔴 The billing company is deliberately NOT named here — see the reassurance
  // line in src/app/page.tsx. The customer sees the exact name on the payment
  // screen and again on their confirmation email, which is where it prevents a
  // chargeback; naming it on a crawlable page is what tied it to this store in
  // search results.
  { q: 'What will show up on my bank statement?', a: 'Card payments appear under our billing company — never 7OHYEA or any product name. You will see the exact name on the payment screen before you pay, and again on your order confirmation. Interac e-Transfer shows the recipient address instead, and crypto payments appear only in your own wallet history.' },
  // "Transit time depends on the service you pick at checkout — the estimate for
  // each is shown beside it" was the old answer. There is nothing to pick: one
  // flat rate, one line in the summary. Replaced with the estimate itself.
  { q: 'When does it ship, and how long does it take?', a: `Orders placed before ${SITE.shipping.cutoffLabel} on a business day are dispatched the same day; after that they go out the next business day. There is no dispatch on Saturday or Sunday, so weekend orders leave on Monday. Most Canadian addresses then receive the parcel within 2–4 business days, and British Columbia is often faster. Those are carrier estimates rather than guarantees, they count business days only, and tracking is emailed as soon as the label is created.` },
  { q: 'What is your return policy?', a: "Because these are research materials, opened items can't be returned. Unopened items in original packaging may be returned within 30 days, less shipping. Damaged or incorrect orders are replaced. Contact us within 7 days." },
  { q: 'Who can order?', a: 'Products are sold for laboratory and research use only. By ordering you confirm the material is for research purposes, will be handled appropriately, and is legal to possess where you are.' },
];

export default function ShippingPage() {
  // These are real questions rendered on this page, so they're eligible for FAQ
  // rich results. Same shape the city pages already use. Only mark up what is
  // actually visible here — schema describing content a visitor can't see is
  // what gets a site's rich results pulled.
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: SHIPPING_FAQS.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };

  return (
    <div className="rise">
      <script type="application/ld+json" suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      {/* Hero */}
      <section style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
        <div className="wrap" style={{ padding: '48px 32px 44px' }}>
          <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--forest)' }}>Shipping &amp; returns</span>
          <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: '16px 0 0', maxWidth: 720 }}>
            Tracked shipping across Canada, from British Columbia.
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.6, color: 'var(--ink-3)', maxWidth: 560, marginTop: 16 }}>
            All orders are processed and shipped from British Columbia for fast, dependable domestic delivery, with no border fees, no USD exchange, and no month-long customs waits.
          </p>
        </div>
      </section>

      <section className="wrap" style={{ padding: '52px 32px 0' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          {SHIPPING_FACTS.map((s, i) => (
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
