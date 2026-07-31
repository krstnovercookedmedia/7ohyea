import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy — 7OHYEA',
  description: 'How 7OHYEA collects, uses, and protects your personal information.',
};

export default function PrivacyPage() {
  const sections = [
    {
      title: '1. Information we collect',
      body: `When you place an order, we collect your name, email address, and shipping address. Payment itself happens outside our site — card payments are processed by Square, e-Transfers by your bank through Interac — so we never receive or store your card numbers. If you contact us, we retain the contents of that inquiry.

We collect standard web analytics (page views, referrers, browser type) through our hosting provider. We do not use third-party advertising trackers.`,
    },
    {
      title: '2. How we use it',
      body: `Order information is used to fulfill your order, send you a confirmation, and communicate about that order. We do not sell, rent, or share your personal information with third parties for marketing purposes.

If you subscribe to our newsletter, your email is used only to send research-related updates and product announcements. You can unsubscribe at any time.`,
    },
    {
      title: '3. Age verification',
      body: `Our products are for adults 19 years of age or older. By placing an order you confirm you meet this requirement. We reserve the right to require additional age verification before fulfilling an order.`,
    },
    {
      title: '4. Cookies',
      body: `We use session cookies to maintain your cart and authentication state. We do not use persistent tracking cookies for advertising. You can disable cookies in your browser, but this may affect cart functionality.`,
    },
    {
      title: '5. Data storage and security',
      body: `Your data is stored in secured cloud infrastructure within Canada. We use industry-standard encryption for data in transit. Access to personal data is restricted to staff who need it to fulfill orders or provide support.`,
    },
    {
      title: '6. Third-party services',
      body: `We use Square for card payment processing (their privacy policy governs your card data), Interac e-Transfer via your own bank, Supabase for database storage, Resend for transactional email, and Vercel for hosting. Each operates under their own privacy policies.`,
    },
    {
      title: '7. Your rights',
      body: `Under PIPEDA and applicable Canadian privacy law, you have the right to access the personal information we hold about you, request corrections, and request deletion of your data (subject to legal retention requirements). To make a request, contact us at the email on our contact page.`,
    },
    {
      title: '8. Changes to this policy',
      body: `We may update this policy from time to time. Material changes will be noted on this page with a revised date. Continued use of the site after changes constitutes acceptance.`,
    },
    {
      title: '9. Contact',
      body: `Questions about this policy? Email us through the contact page or write to: 7OHYEA, British Columbia, Canada.`,
    },
  ];

  return (
    <div className="rise">
      <section style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
        <div className="wrap" style={{ padding: '48px 32px 44px' }}>
          <span className="eyebrow" style={{ marginBottom: 14 }}>Legal</span>
          <h1 className="display" style={{ fontSize: 'clamp(30px,4vw,46px)', lineHeight: 1.08, maxWidth: 640 }}>
            Privacy Policy
          </h1>
          <p style={{ fontSize: 15, color: 'var(--ink-3)', marginTop: 14 }}>Last updated: June 2026</p>
        </div>
      </section>

      <section className="wrap" style={{ padding: '56px 32px 80px', maxWidth: 760 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
          {sections.map((s, i) => (
            <div key={i}>
              <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>{s.title}</h2>
              {s.body.split('\n\n').map((para, j) => (
                <p key={j} style={{ fontSize: 15.5, lineHeight: 1.7, color: 'var(--ink-2)', marginBottom: j < s.body.split('\n\n').length - 1 ? 14 : 0 }}>
                  {para}
                </p>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
