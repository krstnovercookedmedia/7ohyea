import Link from 'next/link';
import type { Metadata } from 'next';
import { absoluteUrl, OG_IMAGE } from '@/lib/seo';

// Owns one audience doubt: "is this legal, and will ordering it cause me
// problems?" — the first-timer's biggest hesitation.
//
// 🔴 REWRITTEN 2026-11-25 for the 30/60/90 sprint. This page used to carry only
// wording reused from elsewhere on the site ("a page like this must not be
// where fresh legal claims get invented"). The sprint brief supplied the US
// facts below explicitly; each is now CITED to a primary source (the Federal
// Register, the US Department of Justice, the Justice Laws site, Health
// Canada) rather than asserted. The rule that survives: nothing here goes
// beyond what a linked source says, and every statement about the law is
// dated, because this area changes month to month.
//
// ⚠️ UPDATE `LAST_UPDATED` WHENEVER AN ANSWER CHANGES, and re-check the US
// facts against the Federal Register before doing so. A stale date on a page
// about whether something is legal is worse than no date.
//
// ⚠️ The FAQPage schema is built from the SAME array the page renders, so the
// structured data cannot say something the page does not (the rule that keeps
// rich results from being pulled).

const LAST_UPDATED = 'December 7, 2026';
const LAST_UPDATED_ISO = '2026-12-07';

export const metadata: Metadata = {
  // "7OH" in the title, "7-OH" in the H1: searchers type both, and the
  // un-hyphenated form is the one with the volume ("is 7oh legal in canada").
  // The description leads with the answer — the page had a 1.2% click rate at
  // position ~7 (GSC, Sep–Dec 2026) with a description that only described.
  title: 'Is 7OH Legal in Canada? Canadian Status (Dec 2026)',
  description:
    'Short answer: 7-OH is not listed under Canada’s Controlled Drugs and Substances Act as of December 2026. What that means and how US rules differ.',
  alternates: { canonical: '/legality' },
  // Next replaces the root openGraph wholesale, so without this block the
  // page shared the home page's og:url (Dec 21 audit). Images are required.
  openGraph: { title: 'Is 7OH Legal in Canada? — 7OHYEA', description: '7-OH is not listed under Canada’s Controlled Drugs and Substances Act as of December 2026. What that means and how US rules differ.', url: '/legality', type: 'website', images: [OG_IMAGE] },
};

const TIMELINE = '/blog/7oh-ban-status-usa-canada-november-2026';

const SOURCES = {
  cdsa: { label: 'Controlled Drugs and Substances Act (Justice Laws)', href: 'https://laws-lois.justice.gc.ca/eng/acts/c-38.8/' },
  hc: { label: 'Health Canada: kratom health risks', href: 'https://www.canada.ca/en/health-canada/topics/buying-using-drug-health-products-safely/kratom-health-risks.html' },
  dojDec: { label: 'US Department of Justice, Dec 4, 2026: temporary Schedule I controls for enhanced 7-OH', href: 'https://www.justice.gov/opa/pr/doj-hhs-announce-temporary-schedule-i-controls-enhanced-7-oh-and-related-opioids' },
  frDec: { label: 'Federal Register document 2026-24914 (publication date Dec 9, 2026)', href: 'https://www.federalregister.gov/public-inspection/2026-24914/schedules-of-controlled-substances-temporary-placement-of-7-hydroxymitragynine-and-mitragynine' },
  frMgm: { label: 'Federal Register, Aug 26, 2026: MGPI, MGM-15 and MGM-16 in Schedule I', href: 'https://www.federalregister.gov/documents/2026/08/26/2026-17429/schedules-of-controlled-substances-temporary-placement-of-mitragynine-pseudoindoxyl-mgm-15-and' },
};

type Faq = { q: string; a: string; sources?: (keyof typeof SOURCES)[]; timeline?: boolean };

const FAQS: Faq[] = [
  {
    q: 'Is 7-OH legal in Canada?',
    a: "As of our last check, 7-hydroxymitragynine (7-OH) is not listed in the schedules of Canada's Controlled Drugs and Substances Act (CDSA). That is not the same as approval: Health Canada has not authorized any kratom-containing product for sale for human use. We sell 7-OH for laboratory and analytical use only, not for human consumption. Provincial rules can differ and can change, so check where you are.",
    sources: ['cdsa', 'hc'],
  },
  {
    // Its own question because it is its own search ("can you buy 7oh in
    // canada", ~650 impressions a quarter), and the answer is about how we
    // sell, which this page can state without going past its sources.
    q: 'Can you buy 7OH in Canada?',
    a: "Yes. As of our last check 7-OH is not listed under the CDSA, and Canadian suppliers, including us, sell it online for laboratory and research use. We ship from British Columbia to Canadian addresses only, and you must be 19 or older to order.",
    sources: ['cdsa'],
  },
  {
    q: 'Is 7-OH being banned?',
    a: "In Canada, no. No change to 7-OH's status under the CDSA has been announced as of our last check. The news you may have seen is American, and US law does not apply in Canada: in the US, the Drug Enforcement Administration (DEA) issued a temporary order on December 4, 2026 that places 7-OH and mitragynine pseudoindoxyl (MGPI) in Schedule I when a product contains more than 1 mg per gram (solids) or 1 mg per mL (liquids), or contains less than 100 times as much mitragynine as 7-OH. The order is filed for publication in the Federal Register on December 9, 2026. A second order keeps MGM-15 and MGM-16 in US Schedule I, where they have been since August 26, 2026.",
    sources: ['cdsa', 'dojDec', 'frDec', 'frMgm'],
    timeline: true,
  },
  {
    q: 'Does the US DEA decision apply in Canada?',
    a: 'No. DEA scheduling is US federal law and does not change Canadian law, which is set by the CDSA and enforced in Canada. It does mean these products cannot lawfully be sent into the US, which is one reason we do not ship there.',
    sources: ['cdsa'],
  },
  {
    q: 'Do you ship to the US?',
    a: 'No. We ship from British Columbia to Canadian addresses only, so nothing crosses a border. Rules in other countries, and in individual provinces, can change, so always check where you are.',
  },
  {
    q: 'What does "research use only" mean for my order?',
    a: 'Everything we sell is supplied for analytical and laboratory work, not for human or animal consumption. Placing an order confirms you are 19 or older and that the material is legal to possess where you are. Each order ships with an itemized receipt.',
  },
  {
    q: 'Will the package say what is inside?',
    a: 'No. Orders ship in plain, unmarked packaging with no product information visible on the outside.',
  },
];

function faqSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url: absoluteUrl('/legality'),
    dateModified: LAST_UPDATED_ISO,
    mainEntity: FAQS.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export default function LegalityPage() {
  return (
    <main style={{ maxWidth: 780, margin: '0 auto', padding: '72px 24px 96px' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema()) }} />
      <span className="eyebrow" style={{ marginBottom: 12, display: 'block' }}>Before you order</span>
      <h1 className="display" style={{ fontSize: 38, lineHeight: 1.12, marginBottom: 12 }}>
        Is 7-OH legal in Canada?
      </h1>
      <p style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 20 }}>
        Last updated: <time dateTime={LAST_UPDATED_ISO}>{LAST_UPDATED}</time>
      </p>
      <p style={{ fontSize: 16.5, lineHeight: 1.7, color: 'var(--ink-2)', marginBottom: 40 }}>
        <strong>The short answer: 7OH (7-hydroxymitragynine) is not a controlled substance in
        Canada as of our last check.</strong> It is not listed under Canada&apos;s Controlled Drugs
        and Substances Act, it can be ordered in Canada for laboratory and research use, and we ship
        within Canada only. US rules, including the DEA&apos;s December 2026 order, are US law and do
        not change Canadian law. For the full timeline, read{' '}
        <Link href={TIMELINE}>Is 7-OH being banned?</Link>
      </p>

      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 18 }}>Frequently asked questions</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
        {FAQS.map(f => (
          <section key={f.q}>
            <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 7 }}>{f.q}</h3>
            <p style={{ fontSize: 15.5, lineHeight: 1.7, color: 'var(--ink-2)', margin: 0 }}>{f.a}</p>
            {(f.sources?.length || f.timeline) && (
              <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--ink-3)', margin: '8px 0 0' }}>
                {f.timeline && <><Link href={TIMELINE}>Full timeline</Link>{f.sources?.length ? ' · ' : ''}</>}
                {f.sources?.length ? 'Sources: ' : ''}
                {f.sources?.map((k, i) => (
                  <span key={k}>
                    {i > 0 && ' · '}
                    <a href={SOURCES[k].href} target="_blank" rel="noopener noreferrer">{SOURCES[k].label}</a>
                  </span>
                ))}
              </p>
            )}
          </section>
        ))}
      </div>

      {/* Stated plainly rather than buried: a page answering "is this legal" is
          exactly where someone might mistake general information for advice. */}
      <div className="card" style={{ padding: '18px 22px', marginTop: 38, borderLeft: '3px solid var(--line)' }}>
        <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--ink-3)', margin: 0 }}>
          This page is general information about how we sell, not legal advice. Rules differ by
          province and country and change over time, so confirm what applies where you are.
        </p>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 34 }}>
        <Link href="/shop" className="btn btn-primary">Shop</Link>
        <Link href="/shipping" className="btn btn-ghost">Shipping &amp; returns</Link>
        <Link href="/contact" className="btn btn-ghost">Ask us something</Link>
      </div>
    </main>
  );
}
