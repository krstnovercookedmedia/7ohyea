import type { Metadata } from 'next';
import { OG_IMAGE } from '@/lib/seo';
import { getProducts } from '@/lib/productsServer';
import { shopCollectionSchema } from '@/lib/siteSchema';

// page.tsx is a client component, so it cannot export metadata. A layout beside
// it is a server component and can — which avoids refactoring the page.
//
// Without this, /shop inherited the site-wide default title, so the shop and the
// homepage were indistinguishable in search results and in a shared link.
export const metadata: Metadata = {
  // 🔑 "Buy 7OH Canada" is the head term the old Wix site ranked #1 for. It is
  // carried by exactly TWO pages, this one and the home page (see the note on
  // `title` in the root layout) — a third would split the signal rather than
  // add to it.
  //
  // ⚠️ "Powder" is back in this title on purpose. It was dropped when the
  // powders were discontinued, and the 2026-09-05 Wix import brought eight of
  // them back; a title that names only tablets sends anyone searching for
  // powder somewhere else, which is the exact failure the original note
  // described in the other direction.
  // ⚠️ Changed 2026-11-25 to the sprint brief's wording, verbatim, on the
  // agency's instruction. "Buy 7OH Canada" now lives on the home page alone.
  // ⚠️ 2026-12-13: the owner approved replacing the sprint-brief title above.
  // /shop's click share collapsed (about 2,480 impressions a week in the
  // 28 days to 12-09, 687 in 12-06..12-12) while /cities/london took "7oh canada".
  // The new title answers the buying query directly and drops "Lab-Tested",
  // which the testing-claims guard polices (see testingCopy.test.ts).
  title: 'Where to Buy 7OH in Canada | Tablets & Powder',
  // 2026-12-21 CTR sprint: leads with dispatch time (matches /shipping).
  description:
    'Shop 7OH, MGM-15 and mitragynine tablets and powders. Order by 2 PM PT for same-day dispatch from BC, tracked across Canada. Research use only.',
  alternates: { canonical: '/shop' },
  openGraph: {
    title: 'Buy 7OH in Canada — Shop Tablets & Powder | 7OHYEA',
    description:
      'Research-grade 7OH tablets in calibrated strengths, plus a full-spectrum blend and mitragynine. Pressed in BC from third-party tested powders.',
    url: '/shop',
    type: 'website',
    // Next REPLACES the root layout's openGraph rather than merging it, so a
    // page that omits this shares with no image card at all. See seo.ts.
    images: [OG_IMAGE],
  },
};

/**
 * 🔴 THE LIST IS BAKED AT BUILD TIME UNLESS THIS IS HERE.
 *
 * `getProducts()` goes through Supabase's own client rather than an
 * instrumented `fetch`, so Next sees no dynamic input and prerenders `/shop`
 * once — which would freeze `itemListElement` at whatever the catalogue held on
 * the day of the last deploy. A product switched off in /admin would go on
 * being advertised to Google, pointing at a page that renders "This product
 * isn't available": the exact drift `/api/cron/redirect-watch` exists to catch,
 * reintroduced in markup no screen shows. The same note sits on `sitemap.ts`
 * for the same reason.
 *
 * ⚠️ An hour, not `force-dynamic`. This page is the landing site for ~15
 * redirected Wix URLs and the catalogue changes a few times a month, so
 * re-rendering it on every request would spend a Supabase query per visitor to
 * be fresher than anyone needs.
 */
export const revalidate = 3600;

/**
 * `/shop`'s own structured data, rendered on the SERVER.
 *
 * 🔴 This is the page every retired `/product-page/…` and `/category/…` Wix URL
 * now lands on — fifteen-odd redirects, carrying the rankings this whole
 * migration exists to protect — and it described itself to a crawler as an
 * untyped document. `page.tsx` is a client component, so the same split the
 * metadata above already uses applies here: a layout beside it is a server
 * component and can emit markup that reaches the HTML.
 *
 * 🔴 The list comes from `getProducts()` — the catalogue the storefront is
 * actually serving. A hand-written one would start correct and quietly rot, in
 * exactly the way the product/redirect map has three times in a month.
 *
 * ⚠️ `getProducts()` falls back to the bundled catalogue on an outage and
 * returns a real empty list when the table is genuinely empty, so the two are
 * already distinguished before they reach here; `shopCollectionSchema` then
 * omits the list rather than publishing one of length zero.
 */
export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const products = await getProducts();
  const jsonLd = shopCollectionSchema(products.map(p => ({ id: p.id, name: p.name })));

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {children}
    </>
  );
}
