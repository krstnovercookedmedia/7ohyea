import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import ProductCard from '@/components/ProductCard';
import AnimateIn from '@/components/AnimateIn';
import CityFaqAccordion from '@/components/CityFaq';
import { FEATURED_IDS } from '@/lib/products';
import { getProducts } from '@/lib/productsServer';
import { CITIES, CITY_SLUGS, getCity, type CityContent } from '@/lib/cities';
import { railVars } from '@/lib/productRail';
import { OG_IMAGE } from '@/lib/seo';
import { breadcrumbSchema } from '@/lib/siteSchema';

const SITE_URL = 'https://7ohyea.ca'; // canonical domain (matches sitemap + metadataBase)

export function generateStaticParams() {
  return CITY_SLUGS.map(city => ({ city }));
}

// force-dynamic: featured products come from getProducts() (a direct Supabase
// call, not a Next-instrumented fetch), so time-based revalidate isn't
// reliable here — same issue confirmed live on /api/products.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ city: string }> }): Promise<Metadata> {
  const { city } = await params;
  const c = getCity(city);
  if (!c) return {};
  const url = `${SITE_URL}/cities/${c.slug}`;
  return {
    title: c.metaTitle,
    description: c.metaDescription,
    alternates: { canonical: url },
    // `images` is required: Next replaces the root layout's openGraph wholesale
    // rather than merging it, so omitting it shares with no card. See seo.ts.
    openGraph: { title: c.metaTitle, description: c.metaDescription, url, type: 'website', images: [OG_IMAGE] },
  };
}

export default async function CityPage({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params;
  const c = getCity(city);
  if (!c) notFound();

  const allProducts = await getProducts();
  const featured = allProducts.filter(p => FEATURED_IDS.includes(p.id));
  // Nearest cities first when the entry names them (Toronto, Vancouver); a page
  // that does not gets the first four others, as before.
  const others: CityContent[] = c.nearby
    ? c.nearby.map(slug => getCity(slug)).filter((x): x is CityContent => !!x)
    : CITIES.filter(x => x.slug !== c.slug).slice(0, 4);
  // (`url` lived here only for the Product schema's Offer. `generateMetadata`
  //  builds its own for the canonical.)

  // Split the body into readable paragraphs (2 sentences each).
  const sentences = c.body.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).filter(Boolean);
  const paras: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) paras.push(sentences.slice(i, i + 2).join(' '));

  // 🔴 There is NO Product schema on this page, and that is the fix for every
  // structured-data error Google reported on 2026-09-14 — 5 Merchant listing
  // issues and 1 Product snippet issue, all six of them from the block that
  // used to sit here:
  //
  //   Missing field "price" (in "offers")              ← the Offer had no price
  //   Either "price" or "priceSpecification.price"     ← the same thing
  //   Missing field "image"                            ← there was no image key
  //   Missing "shippingRate" (offers.shippingDetails)  ← shippingDestination only
  //   Missing "deliveryTime" (offers.shippingDetails)  ← likewise
  //   Missing field "validFrom" (in "offers")          ← likewise
  //
  // 🔑 **It was removed rather than completed, because there is no product
  // here to describe.** "7OH Tablets — Toronto" is not something anyone can
  // buy: no SKU, no price, no photograph, and the `url` pointed at this landing
  // page rather than at any product. Filling the missing fields in would mean
  // inventing a price and an image for a product that does not exist — and
  // structured data that disagrees with the page is how a rich result gets
  // pulled and a Merchant listing suspended, silently, because the markup
  // validates perfectly while being false. Every real product already carries
  // correct `Product` markup on its own page (`product/[id]/layout.tsx`),
  // which is where a shopping result should land.
  //
  // ⚠️ It also carried a claim the 2026-09-06 testing sweep would have struck:
  // "Premium lab-tested 7-hydroxymitragynine TABLETS". Only the powders are
  // tested. It survived because it sat in a schema object rather than in page
  // copy — which is the argument for `testingCopy.test.ts` having a pattern
  // for it rather than relying on a re-read.
  //
  // ⚠️ **The FAQPage schema below is legitimate and stays** — those questions
  // and answers really are on this page. Don't remove it with the Product one.
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: c.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };

  return (
    <div className="rise">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: `7OH in ${c.name}`, path: `/cities/${c.slug}` },
      ])) }} />

      {/* HERO */}
      <section style={{ position: 'relative', background: 'linear-gradient(180deg, #141418 0%, #17171c 60%, #1d1d23 100%)' }}>
        <div className="wrap" style={{ paddingTop: 64, paddingBottom: 60, textAlign: 'center' }}>
          <AnimateIn>
            {/* ⚠️ "Lab-tested POWDERS", never a bare "Lab-tested". On a page
                selling tablets the short form reads as a claim about the
                tablet, which is false — see WHERE THE TESTING ACTUALLY HAPPENS.
                The 2026-09-06 sweep corrected 36 of these in `cities.ts` and
                missed both of this file's. */}
            <span className="eyebrow" style={{ marginBottom: 16, display: 'inline-block', color: '#df413f' }}>Lab-tested powders · Ships across Canada</span>
          </AnimateIn>
          <AnimateIn delay={1}>
            <h1 className="display" style={{ fontSize: 'clamp(2.1rem, 5vw, 3.6rem)', fontWeight: 800, lineHeight: 1.05, letterSpacing: '-0.03em', color: '#fff', marginBottom: 18, maxWidth: 780, marginLeft: 'auto', marginRight: 'auto' }}>
              {c.h1}
            </h1>
          </AnimateIn>
          <AnimateIn delay={2}>
            <p style={{ fontSize: 17, lineHeight: 1.6, color: 'var(--sage-soft)', maxWidth: 620, margin: '0 auto 28px' }}>{c.intro}</p>
          </AnimateIn>
          <AnimateIn delay={3}>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link href="/shop" className="btn btn-primary btn-lg">Shop 7OH tablets</Link>
              <Link href="/learn" className="btn btn-ghost btn-lg" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.28)' }}>About our 7OH</Link>
            </div>
            <p style={{ marginTop: 20, fontSize: 15, color: 'var(--sage-soft)' }}>
              Searching for 7OH near me? <Link href="/7oh-near-me" style={{ color: '#fff', fontWeight: 600, textDecoration: 'underline' }}>See delivery to {c.name} and across Canada</Link>
            </p>
          </AnimateIn>
        </div>
      </section>

      {/* PRODUCTS */}
      <section className="wrap" style={{ paddingTop: 60, paddingBottom: 20 }}>
        <AnimateIn>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 28, gap: 20, flexWrap: 'wrap' }}>
            <div>
              <span className="eyebrow" style={{ marginBottom: 12 }}>Fast delivery to {c.name}</span>
              <h2 className="display" style={{ fontSize: 30 }}>Shop our 7OH tablets</h2>
            </div>
            <Link href="/shop" className="btn btn-ghost">Buy 7OH online in Canada →</Link>
          </div>
        </AnimateIn>
        {/* Same short-row cap as Top Picks — this rail reads the same
            `featured` list, so it empties out in step with it. */}
        <div className="grid-4col product-rail" style={railVars(featured.length)}>
          {featured.map((p, i) => (
            <AnimateIn key={p.id} delay={(Math.min(i + 1, 5)) as 1 | 2 | 3 | 4 | 5}>
              <ProductCard p={p} href={`/product/${p.id}`} />
            </AnimateIn>
          ))}
        </div>
      </section>

      {/* BODY COPY */}
      <section className="wrap" style={{ padding: '50px 32px 20px' }}>
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          {paras.map((p, i) => (
            <AnimateIn key={i} delay={(Math.min(i + 1, 3)) as 1 | 2 | 3}>
              <p style={{ fontSize: 16, lineHeight: 1.75, color: 'var(--ink-2)', marginBottom: 20 }}>{p}</p>
            </AnimateIn>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="wrap" style={{ padding: '50px 32px 20px' }}>
        <AnimateIn>
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            <span className="eyebrow" style={{ marginBottom: 12, display: 'inline-block' }}>Questions</span>
            <h2 className="display" style={{ fontSize: 30 }}>{c.name}: Frequently Asked</h2>
          </div>
        </AnimateIn>
        <CityFaqAccordion items={c.faq} />
        {/* Every city FAQ answers "is it legal here?" in a sentence; the
            sourced, dated answer lives on /legality, and these fifteen pages
            were not linking to it (2026-12-08). */}
        <p style={{ textAlign: 'center', fontSize: 15, marginTop: 24, color: 'var(--ink-2)' }}>
          Is 7OH legal in Canada? <Link href="/legality" style={{ fontWeight: 600 }}>Read the full answer, with sources →</Link>
        </p>
      </section>

      {/* WE SHIP ACROSS CANADA */}
      <section className="wrap" style={{ padding: '60px 32px 80px' }}>
        <div className="card" style={{ padding: '40px 36px', background: 'var(--forest)', color: '#fff', border: 'none', textAlign: 'center' }}>
          <h2 className="display" style={{ fontSize: 26, marginBottom: 8, color: '#fff' }}>We ship 7OH tablets across Canada</h2>
          <p style={{ fontSize: 15, opacity: .85, maxWidth: 520, margin: '0 auto 22px' }}>
            Fast, tracked delivery from our Canadian facility. Shipping calculated at checkout. Also serving:
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 22 }}>
            {others.map(o => (
              <Link key={o.slug} href={`/cities/${o.slug}`} style={{ background: 'var(--forest-well)', color: '#fff', padding: '8px 16px', borderRadius: 'var(--r-pill)', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>
                {o.name}
              </Link>
            ))}
          </div>
          <Link href="/shop" className="btn" style={{ background: 'var(--paper)', color: 'var(--forest)', fontWeight: 700 }}>Buy 7OH online in Canada →</Link>
          <p style={{ fontSize: 14, margin: '18px 0 0' }}>
            <Link href="/7oh-near-me" style={{ color: '#fff', textDecoration: 'underline' }}>Not in one of these cities? 7OH near me, anywhere in Canada</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
