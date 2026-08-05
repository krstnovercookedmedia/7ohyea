import type { Metadata } from 'next';

// page.tsx is a client component, so it cannot export metadata. A layout beside
// it is a server component and can — which avoids refactoring the page.
//
// Without this, /shop inherited the site-wide default title, so the shop and the
// homepage were indistinguishable in search results and in a shared link.
export const metadata: Metadata = {
  title: 'Shop 7OH Tablets & Mitragynine Powder',
  description:
    'Browse lab-tested 7-hydroxymitragynine tablets in 15 mg, 30 mg and 50 mg, full-spectrum blends, and 95% mitragynine powder. Independent COA with every batch. Ships across Canada from British Columbia.',
  alternates: { canonical: '/shop' },
  openGraph: {
    title: 'Shop 7OH Tablets & Mitragynine Powder — 7OHYEA',
    description:
      'Lab-tested 7OH tablets in calibrated strengths, full-spectrum blends and mitragynine powder. Independent COA with every batch.',
    url: '/shop',
    type: 'website',
  },
};

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return children;
}
