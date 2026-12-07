import Link from 'next/link';
import type { Metadata } from 'next';
import ProductCard from '@/components/ProductCard';
import { getProducts } from '@/lib/productsServer';
import { CITIES } from '@/lib/cities';
import { SITE } from '@/config/site';
import { absoluteUrl, OG_IMAGE } from '@/lib/seo';

// Owns one search: "7oh near me" (≈260/mo in Canada, plus "7-oh near me").
// Added 2026-12-08. Before it, the home page carried that search at ~#5 with
// no page written for it, while 7ohlabs.ca ranked #2 with a dedicated one.
//
// 🔑 The honest answer to "near me" is that there is no shop to walk into,
// so this page says so first and then answers the real question underneath
// it: how fast can I get it. Every delivery statement is the /shipping page's
// own wording (Pacific cutoff, business days only, carrier estimates), which
// shippingCopy.test.ts checks on this page too.
//
// It is also the hub for the fifteen city pages, which until now were linked
// only from each other.
//
// ⚠️ The FAQPage schema is built from the SAME array the page renders.

const TITLE = '7OH Near Me in Canada | Order Online, Ships from BC';
const DESCRIPTION =
  `No 7OH store near you? Order online and we ship tracked across Canada from British Columbia. Order by ${SITE.shipping.cutoffLabel} on a business day for same-day dispatch.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/7oh-near-me' },
  openGraph: { title: `${TITLE} — 7OHYEA`, description: DESCRIPTION, url: '/7oh-near-me', type: 'website', images: [OG_IMAGE] },
};

// The product row reads the live catalogue — same reason as /7oh-tablets.
export const revalidate = 3600;

const FAQS: { q: string; a: string }[] = [
  {
    q: 'Is there a 7OH store near me?',
    a: 'We are an online-only Canadian store with no walk-in location. Instead of a shop near you, we ship to your door from British Columbia, to any Canadian address.',
  },
  {
    q: 'How fast will my order arrive?',
    a: `Orders placed before ${SITE.shipping.cutoffLabel} on a business day are dispatched the same day; after that they go out the next business day. There is no dispatch on Saturday or Sunday. Most Canadian addresses then receive the parcel within 2–4 business days, and British Columbia is often faster. Those are carrier estimates, not guarantees, and tracking is emailed as soon as the label is created.`,
  },
  {
    q: 'Can I pick up my order locally?',
    a: 'No. Every order ships tracked; there is no local pickup.',
  },
  {
    q: 'What does the package look like?',
    a: 'A plain mailer with nothing on the outside but the shipping label: no branding and no product names.',
  },
  {
    q: 'Is 7OH legal in Canada?',
    a: "As of our last check, 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act. We sell it for laboratory and research use only, to customers 19 or older. Our legality page has the details and sources.",
  },
];

function faqSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url: absoluteUrl('/7oh-near-me'),
    mainEntity: FAQS.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export default async function SevenOhNearMePage() {
  const tablets = (await getProducts()).filter(p => p.cat === 'tab7oh').slice(0, 4);
  const cities = [...CITIES].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <main className="wrap" style={{ paddingTop: 40, paddingBottom: 80 }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema()) }} />
      <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: 'var(--ink-3)', marginBottom: 18 }}>
        <Link href="/">Home</Link> <span aria-hidden="true">›</span>{' '}
        <span aria-current="page">7OH near me</span>
      </nav>

      <div style={{ maxWidth: 780 }}>
        <h1 className="display" style={{ fontSize: 36, lineHeight: 1.12, marginBottom: 14 }}>
          7OH near me: order online, delivered across Canada
        </h1>
        <p style={{ fontSize: 16.5, lineHeight: 1.7, color: 'var(--ink-2)', marginBottom: 14 }}>
          <strong>There is no 7OHYEA store to walk into. We are online only, and we ship to your
          door from British Columbia.</strong> Order before {SITE.shipping.cutoffLabel} on a business
          day and your order is dispatched the same day. Most Canadian addresses receive it within
          2–4 business days, tracked, in plain packaging.
        </p>
        <p style={{ fontSize: 16, lineHeight: 1.7, color: 'var(--ink-2)', marginBottom: 32 }}>
          Our 7OH tablets are pressed in British Columbia from 7OH powder that goes to a
          third-party lab for testing first. Everything is sold for laboratory and research use
          only, to customers 19 or older, and ships within Canada only.
        </p>
      </div>

      {tablets.length > 0 && (
        <section style={{ marginBottom: 48 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 18 }}>7OH tablets</h2>
          <div className="shop-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 22 }}>
            {tablets.map(p => <ProductCard key={p.id} p={p} href={`/product/${p.id}`} />)}
          </div>
          <div style={{ marginTop: 22 }}>
            <Link href="/7oh-tablets" className="btn btn-ghost">All 7OH tablets →</Link>
          </div>
        </section>
      )}

      <section style={{ marginBottom: 48 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Delivery to your city</h2>
        <p style={{ fontSize: 15.5, lineHeight: 1.7, color: 'var(--ink-2)', marginBottom: 18, maxWidth: 780 }}>
          We ship anywhere in Canada. These cities have their own page with local delivery details:
        </p>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
          {cities.map(c => (
            <li key={c.slug}>
              <Link href={`/cities/${c.slug}`} style={{ fontWeight: 600 }}>7OH in {c.name}</Link>
              <span style={{ color: 'var(--ink-3)', fontSize: 13.5 }}>, {c.province}</span>
            </li>
          ))}
        </ul>
      </section>

      <section style={{ maxWidth: 780 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 18 }}>Frequently asked questions</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
          {FAQS.map(f => (
            <section key={f.q}>
              <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 7 }}>{f.q}</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.7, color: 'var(--ink-2)', margin: 0 }}>{f.a}</p>
            </section>
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 34 }}>
          <Link href="/shop" className="btn btn-primary">Shop</Link>
          <Link href="/shipping" className="btn btn-ghost">Shipping &amp; returns</Link>
          <Link href="/legality" className="btn btn-ghost">Is 7OH legal in Canada?</Link>
        </div>
      </section>
    </main>
  );
}
