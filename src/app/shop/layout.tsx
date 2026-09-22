import type { Metadata } from 'next';
import { OG_IMAGE } from '@/lib/seo';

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
  title: 'Buy 7OH in Canada | Shop Tablets & Powder',
  description:
    'Buy 7OH in Canada. Research-grade 7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, plus full-spectrum blends, mitragynine and loose powder sold by the gram.',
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

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return children;
}
