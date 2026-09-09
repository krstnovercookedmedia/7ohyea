import Link from 'next/link';

// Owns one audience doubt: "is this legal, and will ordering it cause me
// problems?" — the first-timer's biggest hesitation, and until now the only
// answers lived inside a city-page FAQ and a paragraph of shop body copy, where
// nobody with that worry would think to look.
//
// Every legal statement here is the wording already used elsewhere on the site
// (src/lib/products.ts FAQ and the /shop section). Nothing new is asserted:
// a page like this must not be where fresh legal claims get invented.

export const metadata = {
  title: 'Is 7OH legal in Canada?',
  description:
    'Where 7-hydroxymitragynine sits under Canadian law, what research-use-only means for your order, and how it arrives.',
  alternates: { canonical: '/legality' },
};

const POINTS: { q: string; a: string }[] = [
  {
    q: 'Is 7OH a controlled substance in Canada?',
    a: "7-hydroxymitragynine is not listed as a controlled substance under Canada's Controlled Drugs and Substances Act (CDSA), so it is not illegal to purchase or possess for research purposes. It is not approved for human consumption. Provincial laws vary and can change, so confirm the rules where you are.",
  },
  {
    q: 'What does "research use only" actually mean for my order?',
    // 🔴 "Each item is labelled with its batch information" removed 2026-09-09,
    // for the reason the client gave for the home page: there is no proper
    // labelling or packaging yet, so it described something that does not exist
    // — on the one page whose whole job is claims a customer can rely on. Found
    // by sweeping for the same phrasing rather than by being reported, which is
    // why the guard in testingCopy.test.ts now covers labelling too.
    // The receipt half is true and stays.
    a: 'Everything we sell is supplied for analytical and laboratory work, not for human or animal consumption. Placing an order confirms you are of legal age in your province and that the material is legal to possess where you are. Each order ships with an itemized receipt.',
  },
  {
    q: 'Do I need a licence or a prescription?',
    a: 'No prescription is involved and there is no waitlist. Orders are age-verified, and you confirm at checkout that the material is legal to possess at your address.',
  },
  {
    q: 'Will the package say what is inside?',
    a: 'No. Orders ship in plain, unmarked packaging with no product information visible on the exterior. The batch label and receipt are inside.',
  },
  {
    q: 'Do you ship outside Canada?',
    a: 'No. Orders ship from British Columbia to Canadian addresses only, so nothing crosses a border, and there are no customs holds, duties or exchange-rate surprises.',
  },
];

export default function LegalityPage() {
  return (
    <main style={{ maxWidth: 780, margin: '0 auto', padding: '72px 24px 96px' }}>
      <span className="eyebrow" style={{ marginBottom: 12, display: 'block' }}>Before you order</span>
      <h1 className="display" style={{ fontSize: 38, lineHeight: 1.12, marginBottom: 16 }}>
        Where 7OH stands under Canadian law
      </h1>
      <p style={{ fontSize: 16.5, lineHeight: 1.7, color: 'var(--ink-2)', marginBottom: 40 }}>
        The short version: it is not a controlled substance federally, it is sold here for
        laboratory and research use only, and it ships plainly within Canada. The detail is below.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
        {POINTS.map(p => (
          <section key={p.q}>
            <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 7 }}>{p.q}</h2>
            <p style={{ fontSize: 15.5, lineHeight: 1.7, color: 'var(--ink-2)', margin: 0 }}>{p.a}</p>
          </section>
        ))}
      </div>

      {/* Stated plainly rather than buried: a page answering "is this legal" is
          exactly where someone might mistake general information for advice. */}
      <div className="card" style={{ padding: '18px 22px', marginTop: 38, borderLeft: '3px solid var(--line)' }}>
        <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--ink-3)', margin: 0 }}>
          This page is general information about how we sell, not legal advice. Rules differ by
          province and change over time, so confirm what applies where you are.
        </p>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 34 }}>
        <Link href="/learn" className="btn btn-primary">Handling &amp; Purity</Link>
        <Link href="/shipping" className="btn btn-ghost">Shipping &amp; returns</Link>
        <Link href="/contact" className="btn btn-ghost">Ask us something</Link>
      </div>
    </main>
  );
}
