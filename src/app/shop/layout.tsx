import type { Metadata } from 'next';
import { OG_IMAGE } from '@/lib/seo';

// page.tsx is a client component, so it cannot export metadata. A layout beside
// it is a server component and can — which avoids refactoring the page.
//
// Without this, /shop inherited the site-wide default title, so the shop and the
// homepage were indistinguishable in search results and in a shared link.
export const metadata: Metadata = {
  // "Mitragynine Powder" was in here until the powders were discontinued. The
  // live catalogue is 13 products and every one is a pressed tablet, so the old
  // title advertised a line that no longer exists — and sent anyone searching for
  // powder to a page that has none.
  title: 'Shop 7OH & Mitragynine Tablets',
  description:
    'Research-grade 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, plus a full-spectrum blend and 100 mg mitragynine. Pressed in BC from third-party tested powders.',
  alternates: { canonical: '/shop' },
  openGraph: {
    title: 'Shop 7OH & Mitragynine Tablets — 7OHYEA',
    description:
      'Research-grade 7OH tablets in calibrated strengths, plus a full-spectrum blend and mitragynine. Pressed in BC from third-party tested powders.',
    url: '/shop',
    type: 'website',
    // Next REPLACES the root layout's openGraph rather than merging it, so a
    // page that omits this shares with no image card at all. See seo.ts.
    images: [OG_IMAGE],
  },
};

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return children;
}
