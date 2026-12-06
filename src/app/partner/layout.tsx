import type { Metadata } from 'next';
import { OG_IMAGE } from '@/lib/seo';

// page.tsx is a client component, so it cannot export metadata. A layout beside
// it is a server component and can — the same arrangement /shop uses, and it
// avoids refactoring a working page just to describe it.
//
// Titles are BARE. The root layout applies `template: '%s — 7OHYEA'`, so any
// title carrying the brand renders it twice. og:title is not templated, so that
// one does carry it.

export const metadata: Metadata = {
  title: 'Partner Program for Wholesalers & Practitioners',
  description:
    "Apply to partner with 7OHYEA. Every application is reviewed individually. No per-sale bounties, required disclosure, and no health claims.",
  alternates: { canonical: '/partner' },
  openGraph: {
    title: 'Partner Program — 7OHYEA',
    description:
      "Apply to partner with 7OHYEA. Every application is reviewed individually. No per-sale bounties, required disclosure, and no health claims.",
    url: '/partner',
    type: 'website',
    // Next REPLACES the root layout's openGraph rather than merging it, so a
    // page that omits this shares with no image card at all. See seo.ts.
    images: [OG_IMAGE],
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
