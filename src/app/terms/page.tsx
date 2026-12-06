import Link from 'next/link';
import type { Metadata } from 'next';
import { OG_IMAGE } from '@/lib/seo';

// Bare title: the root layout appends ' — 7OHYEA' via its template.
export const metadata: Metadata = {
  title: 'Terms & Conditions for Research Product Orders',
  description:
    "Terms for ordering from 7OHYEA, including research-use-only conditions, age requirements, no medical claims, and Canadian delivery.",
  alternates: { canonical: '/terms' },
  openGraph: {
    title: 'Terms & Conditions — 7OHYEA',
    description:
      "Terms for ordering from 7OHYEA, including research-use-only conditions, age requirements, no medical claims, and Canadian delivery.",
    url: '/terms',
    type: 'website',
    // Next REPLACES the root layout's openGraph rather than merging it, so a
    // page that omits this shares with no image card at all. See seo.ts.
    images: [OG_IMAGE],
  },
};


const SECTIONS = [
  { h: '1. Eligibility & age', b: 'You must be of legal age in your province of residence to purchase. By placing an order you confirm you meet this requirement and that the products are legal to possess where you live. We may decline or cancel orders that cannot be lawfully fulfilled.' },
  { h: '2. Intended use: research only', b: 'Products are sold strictly for laboratory, research, and analytical use. They are not food, drugs, or dietary supplements, are not approved by Health Canada or the FDA, are not intended for human or animal consumption, and are not intended to diagnose, treat, cure, or prevent any disease. You are responsible for handling and using products lawfully and safely.' },
  { h: '3. No medical claims', b: 'Nothing on this site constitutes medical advice or a representation that the products are safe for consumption. Educational and handling content is provided as a general reference for research use only.' },
  { h: '4. Orders & pricing', b: 'All prices are in Canadian dollars and may change without notice. We reserve the right to limit quantities, correct pricing errors, and refuse service. Title and risk of loss pass to you on delivery to the carrier.' },
  { h: '5. Shipping', b: 'We ship within Canada only. Delivery estimates are not guarantees. Carriers may require proof of age on delivery.' },
  { h: '6. Returns', b: 'Opened research materials are non-returnable for safety reasons. Unopened items may be returned within 30 days as described in our Shipping & Returns policy, which forms part of these terms.' },
  { h: '7. Assumption of risk', b: "You acknowledge the products are research chemicals that carry inherent risks and must be handled only by appropriately equipped parties for research purposes. You assume full responsibility for their lawful and safe handling. To the maximum extent permitted by law, 7ohyea's liability is limited to the amount you paid for the product at issue." },
  { h: '8. Governing law & disputes', b: 'These terms are governed by the laws of British Columbia and the applicable laws of Canada. Disputes will be resolved in the courts of British Columbia, or by binding arbitration where permitted.' },
  { h: '9. Changes', b: 'We may update these terms at any time. Continued use of the site after changes constitutes acceptance of the revised terms.' },
];

export default function TermsPage() {
  return (
    <div className="rise">
      {/* Hero */}
      <section style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
        <div className="wrap" style={{ padding: '48px 32px 44px' }}>
          <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--forest)' }}>Legal</span>
          <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: '16px 0 0', maxWidth: 720 }}>
            Terms &amp; Conditions
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.6, color: 'var(--ink-3)', maxWidth: 560, marginTop: 16 }}>
            Last updated: 2026. Please read these terms carefully before purchasing.
          </p>
        </div>
      </section>

      <section className="wrap" style={{ padding: '36px 32px 0', maxWidth: 820 }}>
        <div className="card" style={{ padding: '16px 20px', background: 'var(--warn-bg)', border: 'none', display: 'flex', gap: 11, alignItems: 'flex-start', marginBottom: 36 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--warn)" strokeWidth="2" style={{ flexShrink: 0, marginTop: 1 }}>
            <path d="M12 2L2 20h20L12 2z" strokeLinejoin="round"/>
            <path d="M12 9v5M12 17h.01" strokeLinecap="round"/>
          </svg>
          <p style={{ fontSize: 13, color: 'var(--warn)', lineHeight: 1.55 }}>
            This is a draft template for demonstration only. It is <strong>not legal advice</strong>. Have a qualified lawyer review and adapt these terms for your jurisdiction before going live.
          </p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
          {SECTIONS.map((s, i) => (
            <div key={i}>
              <h3 style={{ fontSize: 18, marginBottom: 8 }}>{s.h}</h3>
              <p style={{ fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.65 }}>{s.b}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: '64px 32px 0' }}>
        <div className="card" style={{ padding: '44px', textAlign: 'center', background: 'var(--sage-tint)', border: 'none' }}>
          <h2 className="display" style={{ fontSize: 28, marginBottom: 10 }}>Questions?</h2>
          <p style={{ fontSize: 15, color: 'var(--ink-2)', marginBottom: 22, maxWidth: 440, margin: '0 auto 22px' }}>
            Reach out if you have questions about our terms or policies.
          </p>
          <Link href="/contact" className="btn btn-primary">Contact us</Link>
        </div>
      </section>
    </div>
  );
}
