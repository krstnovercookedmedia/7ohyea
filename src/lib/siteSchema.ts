// Site-wide JSON-LD: Organization + WebSite, and nothing else.
//
// 🔴 WHY THIS EXISTS. Three external SEO crawls in a row reported "Json ld
// missing" as a HIGH-severity finding on the home page, `/about`, `/contact`,
// `/terms`, `/partner` and every URL that redirects to `/shop`. The finding is
// TRUE — only four files in this repo emitted structured data (the product
// page, the blog article, the city pages and `/shipping`), so most of the site
// described itself to a crawler as an untyped document.
//
// 🔴 WHAT IT DELIBERATELY IS NOT. Each of those reports also arrived carrying a
// ready-made payload to paste in, and each was refused — see "What an SEO
// tool's SUGGESTED payload is worth here" in CLAUDE.md. Those payloads invented
// SKUs (`7OH-30MG-ICE-BERRY`), manufacturer part numbers, nine priced offers,
// `availability: InStock` for products that are switched off, a
// `shippingRate` of `0.00` that no page here is allowed to state, and the
// banned testing claims ("verified alkaloid content", "Certificate of analysis:
// Available"). Structured data that disagrees with the page is how a rich
// result gets pulled and a Merchant listing suspended — silently, because the
// markup validates perfectly while being false.
//
// 🔑 So everything in this file is a fact already published on the site, in
// the owner's own words, read from `SITE` rather than retyped. Nothing here
// describes a product, a price or a shipping rate. If a future edit wants to
// add one of those, it belongs on the product page, which is the one file
// allowed to declare a `Product` (`productSchema.test.ts`).

import { SITE } from '@/config/site';
import { SITE_URL, absoluteUrl } from './seo';

/**
 * Stable `@id` anchors.
 *
 * 🔑 They are what let this block be rendered on EVERY page without being
 * read as a hundred different organisations. Two nodes carrying one `@id` are
 * one node to a consumer, so a sitewide graph collapses to a single
 * Organization — which is also what makes `publisher: { '@id': ORG_ID }` a
 * reference rather than a second copy of the same facts.
 */
export const ORG_ID = `${SITE_URL}/#organization`;
export const SITE_ID = `${SITE_URL}/#website`;

export interface JsonLdNode {
  '@type': string;
  '@id'?: string;
  [key: string]: unknown;
}

/**
 * The store, as an organisation.
 *
 * 🔴 The LEGAL ENTITY IS NOT IN HERE, and that is not an omission. The billing
 * name reaches no crawlable page by design (`billingName.test.ts` fails the
 * build if it appears outside `app/cart/` and the order emails) — a customer's
 * search for it returned this storefront, which is the whole reason it was
 * stripped. A `legalName` here would put it back on all ~130 prerendered pages
 * at once, in a field whose entire purpose is to be machine-read.
 *
 * ⚠️ `sameAs` is omitted because every handle in `SITE.social` is empty. An
 * invented or guessed profile URL is the same class of mistake as an invented
 * SKU, and a wrong one tells Google this brand is somebody else.
 */
export function organizationSchema(): JsonLdNode {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: SITE.brandName,
    url: SITE_URL,
    // Google reads `logo` for the knowledge panel. The light lockup is the
    // black-wordmark colourway, which is the one that survives on the white
    // card a result is drawn on; dimensions are the real file's.
    logo: {
      '@type': 'ImageObject',
      url: absoluteUrl('/logo-lockup-light.png'),
      width: 1093,
      height: 256,
    },
    image: absoluteUrl('/og-image.png'),
    // ⚠️ `contactEmail`, never `etransferEmail`. The second one is a bank
    // auto-deposit address, not an inbox — the distinction recorded on `SITE`
    // itself, and two surfaces had already reached for the wrong one while the
    // strings happened to match. Publishing it here would also put the billing
    // entity, which that address contains, onto every page.
    email: SITE.contactEmail,
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: SITE.contactEmail,
      areaServed: 'CA',
      availableLanguage: 'en',
    },
    areaServed: {
      '@type': 'Country',
      name: 'Canada',
    },
  };
}

/**
 * The site itself.
 *
 * 🔴 NO `potentialAction` / `SearchAction`, deliberately. The obvious addition
 * is a sitelinks search box pointing at `/shop?q={search_term_string}` — and
 * `/shop` holds its search in component state and reads no query parameter at
 * all, so that template resolves to the unfiltered shop. It would be a URL we
 * told Google works and which does not, which is the same failure as the
 * invented offers above wearing a different hat. If URL-driven search is ever
 * built, add it then.
 */
export function webSiteSchema(): JsonLdNode {
  return {
    '@type': 'WebSite',
    '@id': SITE_ID,
    url: SITE_URL,
    name: SITE.brandName,
    inLanguage: 'en-CA',
    publisher: { '@id': ORG_ID },
  };
}

/**
 * The sitewide graph, as one `<script>` payload.
 *
 * ⚠️ ONE `@graph` rather than two separate blocks: a single node list is what
 * makes the `@id` cross-reference above resolvable without a consumer having to
 * stitch two documents together.
 */
export function siteGraph(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [organizationSchema(), webSiteSchema()],
  };
}

/**
 * `/shop` as a listing of the products that are actually on sale.
 *
 * 🔴 BUILT FROM THE LIVE CATALOGUE, NEVER FROM A HAND-WRITTEN LIST. Eight
 * products are `active = false` on purpose and the set moves — it has drifted
 * three times in a month, which is why `/api/cron/redirect-watch` exists. A
 * list typed out here would start accurate and quietly begin advertising dead
 * URLs, with every one of them a 308 into "This product isn't available".
 *
 * 🔴 Each entry carries a URL AND A NAME, AND NO OFFER. An `ItemList` whose
 * members are nested `Product` objects is the shape every one of those pasted
 * payloads wanted, and it would need a price, an availability and a currency
 * per item — i.e. the catalogue restated in a second place, able to disagree
 * with the product page that already states it correctly. The product page is
 * where an offer lives; this says only "these are the pages, in this order".
 */
export function shopCollectionSchema(products: { id: string; name: string }[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${SITE_URL}/shop#collection`,
    url: absoluteUrl('/shop'),
    name: 'Shop',
    isPartOf: { '@id': SITE_ID },
    // ⚠️ Omitted entirely when the catalogue came back empty, rather than
    // emitted as a list of nothing. An empty `itemListElement` states that the
    // store sells nothing, which during a database outage is a confident lie
    // — the `dbFallback.ts` empty-vs-broken rule, one layer out.
    ...(products.length
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: products.length,
            itemListElement: products.map((p, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              name: p.name,
              url: absoluteUrl(`/product/${p.id}`),
            })),
          },
        }
      : {}),
  };
}

/**
 * A category landing page (`/7oh-tablets`, `/mgm-15`): CollectionPage +
 * ItemList + BreadcrumbList in one graph (2026-11-25 sprint).
 *
 * Same rules as `shopCollectionSchema` above, for the same reasons: entries are
 * `url` + `name` and NO offer (the product page is the one file that may
 * declare a `Product`), the list comes from the live catalogue, and an empty
 * list is omitted rather than published as "this range is empty".
 */
export function categoryCollectionSchema(
  slug: string,
  name: string,
  products: { id: string; name: string }[],
): Record<string, unknown> {
  const url = absoluteUrl(`/${slug}`);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${url}#collection`,
        url,
        name,
        isPartOf: { '@id': SITE_ID },
        breadcrumb: { '@id': `${url}#breadcrumb` },
        ...(products.length
          ? {
              mainEntity: {
                '@type': 'ItemList',
                numberOfItems: products.length,
                itemListElement: products.map((p, i) => ({
                  '@type': 'ListItem',
                  position: i + 1,
                  name: p.name,
                  url: absoluteUrl(`/product/${p.id}`),
                })),
              },
            }
          : {}),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
          { '@type': 'ListItem', position: 2, name: 'Shop', item: absoluteUrl('/shop') },
          { '@type': 'ListItem', position: 3, name, item: url },
        ],
      },
    ],
  };
}

/**
 * A BreadcrumbList for any page (Dec 21 audit: it was only on the six category
 * and guide pages, so product, blog and city results showed a bare URL path
 * where Google can show a trail).
 *
 * Names are the page's own labels and every `item` is absolute. The last
 * crumb is the page itself.
 */
export interface Crumb { name: string; path: string }

export function breadcrumbSchema(crumbs: Crumb[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: absoluteUrl(c.path),
    })),
  };
}

/**
 * The return policy the site already publishes on /shipping and in the terms:
 * unopened items in original packaging, returnable within 30 days by mail,
 * "less shipping". Nothing here that /shipping does not say. It is attached to
 * each product's Offer.
 *
 * ⚠️ If /shipping's return window or the "less shipping" rule changes, change
 * this in the same edit: structured data that disagrees with the page is how
 * a Merchant listing gets suspended.
 *
 * 🔴 `returnFees` is ReturnFeesCustomerResponsibility — "the buyer handles and
 * pays for return shipping" — and NOT ReturnShippingFees, which this shipped as
 * until 2026-12-22. They are not synonyms, and the difference is who charges:
 * ReturnShippingFees is a fee THE MERCHANT levies to take the item back, which
 * is why Google then requires `returnShippingFeesAmount` beside it. This store
 * levies no such fee. The customer mails it back with their own carrier, and
 * what that costs is decided by their address and their choice of service.
 * 🔑 So the Search Console warning ("Missing field returnShippingFeesAmount",
 * 2026-12-22) was Google correctly asking the price of a fee we do not charge,
 * and the fix is the honest enum rather than a number.
 * ⚠️ **Do not silence that warning by inventing an amount.** There is no figure
 * to state — the same reason `shippingCopy.test.ts` forbids any page naming a
 * shipping price — and a fabricated one would be a machine-readable claim about
 * the customer's money, shown in shopping results. `breadcrumbSchema.test.ts`
 * fails on both halves: a ReturnShippingFees with no amount, and an amount at
 * all.
 */
export const RETURN_DAYS = 30;

export function merchantReturnPolicy(): Record<string, unknown> {
  return {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'CA',
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: RETURN_DAYS,
    returnMethod: 'https://schema.org/ReturnByMail',
    returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
    itemCondition: 'https://schema.org/NewCondition',
    merchantReturnLink: absoluteUrl('/shipping'),
  };
}
