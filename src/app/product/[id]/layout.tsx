import { getProductById, getProducts } from '@/lib/productsServer';
import type { Metadata } from 'next';
import { absoluteImageUrl, absoluteUrl, OG_IMAGE } from '@/lib/seo';
import { getReviewAggregate, readProductReviews } from '@/lib/reviewsServer';
import { unitPrice, PRODUCTS } from '@/lib/products';
import { notFound, permanentRedirect } from 'next/navigation';
import { productSeoTitle, productSeoDescription } from '@/lib/productSeo';
import { landingForCategory, categoryPageFor } from '@/lib/categoryPages';
import { breadcrumbSchema, merchantReturnPolicy, type Crumb } from '@/lib/siteSchema';
import { ProductSeedProvider } from '@/components/ProductSeed';

/**
 * 🔴 A PRODUCT THE STORE DOES NOT SERVE GETS A REAL ANSWER, NOT A 200.
 *
 * These pages used to render "Product not found" with HTTP 200 — a soft 404
 * that keeps a dead URL in Google's index, spending crawl and ranking on a page
 * that says nothing. Now:
 *  • an id the store KNOWS (it is in the bundled catalogue — i.e. a product
 *    that existed and was switched off) → 308 to its category landing page, so
 *    the ranking it earned lands somewhere relevant;
 *  • an id nobody has ever sold → a genuine 404.
 *
 * 🔑 Decided from the LIVE catalogue on every request, never a hand list. The
 * moment a product is switched back on in /admin, `getProductById` finds it and
 * the page renders again — no code to remember to change, which is the drift
 * `RETIRED_PRODUCT_IDS` has suffered in both directions. ⚠️ An outage does not
 * trip this: `getProducts()` falls back to the bundled catalogue, which still
 * contains every one of these ids.
 */
function goneProduct(id: string): never {
  const known = PRODUCTS.find(p => p.id === id);
  if (known) permanentRedirect(landingForCategory(known.cat));
  notFound();
}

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
  if (!p) goneProduct(id);

  const image = absoluteImageUrl(p.img);
  // ⚠️ The fallback said "Lab-tested and shipped from British Columbia" until
  // 2026-09-22, i.e. it asserted the TABLET was tested — the claim the
  // 2026-09-06 sweep removed from ~50 places, surviving here because it sits in
  // a template literal with the product name between the two words the guard
  // looks for. Only the powders are tested. It also fires for eleven products
  // whose `blurb` is empty, so it was the description Google had for them.
  // 🔴 Never `blurb` — see productSeo.ts for what that column was leaking into
  // search results.
  const description = productSeoDescription(p);
  const url = absoluteUrl(`/product/${p.id}`);

  return {
    title: productSeoTitle(p),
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
  // The whole live catalogue rather than `getProductById`, which reads the same
  // list and discards it: the page seeds its related rail from it (see
  // ProductSeed.tsx — the bundled list carries retired products).
  const catalog = await getProducts();
  const p = catalog.find(x => x.id === id);
  if (!p) goneProduct(id);

  const image = absoluteImageUrl(p.img);
  // The list is read beside the aggregate, not derived from it: the aggregate
  // drives the JSON-LD and must keep coming from getReviewAggregate (the
  // standing rule above). A failed list read seeds nothing and the page falls
  // back to fetching, exactly as before.
  const [reviews, reviewList] = await Promise.all([
    getReviewAggregate(p.id),
    readProductReviews(p.id).catch(() => null),
  ]);
  const inStock = p.stock === undefined || p.stock === null || p.stock > 0;

  const jsonLd = {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: p.name,
    // The same checked sentence as the meta description. `blurb` carried
    // testing claims that are false of the tablets, straight into structured
    // data Google reads as the seller's own statement.
    description: productSeoDescription(p),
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
      // The 30-day unopened-returns policy /shipping already publishes.
      hasMerchantReturnPolicy: merchantReturnPolicy(),
    },
  };

  // Home > Shop > category landing (when the product has one) > product.
  const landing = categoryPageFor(p.cat);
  const crumbs: Crumb[] = [
    { name: 'Home', path: '/' },
    { name: 'Shop', path: '/shop' },
    ...(landing ? [{ name: landing.crumb, path: `/${landing.slug}` }] : []),
    { name: p.name, path: `/product/${p.id}` },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema(crumbs)) }} />
      <ProductSeedProvider product={p} catalog={catalog} reviews={reviewList}>{children}</ProductSeedProvider>
    </>
  );
}
