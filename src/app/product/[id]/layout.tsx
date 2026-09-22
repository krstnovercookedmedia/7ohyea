import { getProductById } from '@/lib/productsServer';
import type { Metadata } from 'next';
import { absoluteImageUrl, absoluteUrl, OG_IMAGE } from '@/lib/seo';
import { getReviewAggregate } from '@/lib/reviewsServer';
import { unitPrice } from '@/lib/products';

// Module scope, not per render: react-hooks flags reading the clock inside a
// render body even in a server component. Computed once when the module loads,
// which is fine for a 90-day window — serverless instances are short-lived, and
// the exact day this lands on doesn't matter.
const PRICE_VALID_UNTIL = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
  .toISOString().split('T')[0];

// page.tsx is a client component, so per-product metadata lives here.
//
// Two things that were wrong and are easy to reintroduce:
//
//  1. The root layout sets `title.template = '%s — 7OHYEA'`. Returning
//     `${p.name} — 7OHYEA` here therefore rendered
//     "30 mg 7OH Tablet — Blue Raspberry — 7OHYEA — 7OHYEA". Return the bare
//     name and let the template add the brand exactly once.
//  2. og:image was built as `https://7ohyea.ca${p.img}`. That's fine for the
//     original catalogue paths but products.img can now also hold an absolute
//     Supabase Storage URL (anything uploaded via /admin), which that turns into
//     "https://7ohyea.ca https://xyz.supabase.co/..." — a product with no image
//     in search and no preview when the link is shared. absoluteImageUrl handles
//     both shapes.

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const p = await getProductById(id);
  if (!p) return { title: 'Product not found' };

  const image = absoluteImageUrl(p.img);
  // ⚠️ The fallback said "Lab-tested and shipped from British Columbia" until
  // 2026-09-22, i.e. it asserted the TABLET was tested — the claim the
  // 2026-09-06 sweep removed from ~50 places, surviving here because it sits in
  // a template literal with the product name between the two words the guard
  // looks for. Only the powders are tested. It also fires for eleven products
  // whose `blurb` is empty, so it was the description Google had for them.
  const description = p.blurb || `${p.name} — made in British Columbia from third-party tested powders, shipped Canada-wide.`;
  const url = absoluteUrl(`/product/${p.id}`);

  return {
    title: p.name,
    description,
    // Products are reachable from /shop and the city pages; a canonical keeps
    // those from competing with each other in search.
    alternates: { canonical: `/product/${p.id}` },
    openGraph: {
      title: `${p.name} — 7OHYEA`,
      description,
      url,
      type: 'website',
      // 🔴 The brand card is the FLOOR, not an empty tag. `p.img` is null for
      // eleven of the twelve products imported from Wix on 2026-09-05 (the
      // powders, which have no photograph yet), and `absoluteImageUrl` also
      // returns undefined for anything that is not a plain site-relative path
      // or an https URL. Before this those pages shared to Facebook, Slack and
      // iMessage as a bare text link — a product page with no picture at all,
      // which is the one page type where the picture is the point.
      images: [image ? { url: image, alt: p.name } : OG_IMAGE],
    },
    twitter: {
      // Always the large card now: there is always an image to put in it.
      card: 'summary_large_image',
      title: `${p.name} — 7OHYEA`,
      description,
      images: [image ?? absoluteUrl(OG_IMAGE.url)],
    },
  };
}

/**
 * Product JSON-LD, rendered on the SERVER.
 *
 * It used to live in page.tsx, which is a client component — so it never appeared
 * in the HTML at all (verified: zero `ld+json` in the response) and only existed
 * after hydration. Googlebot renders JS and would usually still find it, but
 * Bing and every link-unfurler would not.
 *
 * aggregateRating comes from getReviewAggregate — the reviews table — and is
 * omitted when there are no approved reviews. It must NEVER come from
 * products.rating / products.reviews: those are seeded marketing values, and
 * publishing them as review markup is exactly what Google penalises.
 */
export default async function ProductLayout(
  { children, params }: { children: React.ReactNode; params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const p = await getProductById(id);
  if (!p) return <>{children}</>;

  const image = absoluteImageUrl(p.img);
  const reviews = await getReviewAggregate(p.id);
  const inStock = p.stock === undefined || p.stock === null || p.stock > 0;

  const jsonLd = {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: p.name,
    description: p.blurb || undefined,
    ...(image ? { image } : {}),
    brand: { '@type': 'Brand', name: '7OHYEA' },
    sku: p.id,
    ...(reviews ? {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: reviews.average.toFixed(1),
        reviewCount: reviews.count,
        bestRating: 5,
        worstRating: 1,
      },
    } : {}),
    offers: {
      '@type': 'Offer',
      priceCurrency: 'CAD',
      // 🔴 The price a customer will actually be charged, so a percentage sale
      // has to be in it. A structured-data price that disagrees with the page is
      // how a rich result gets pulled and a Merchant listing suspended — and it
      // is silent: the markup validates perfectly, it is just wrong.
      price: unitPrice(p).toFixed(2),
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      // Google wants an expiry on an Offer or it may treat the price as stale.
      priceValidUntil: PRICE_VALID_UNTIL,
      url: absoluteUrl(`/product/${p.id}`),
      seller: { '@type': 'Organization', name: '7OHYEA' },
    },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {children}
    </>
  );
}
