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
  title: 'Handling, Purity & Lab Testing',
  description:
    "How to store, handle and verify research-grade 7-hydroxymitragynine, what a certificate of analysis shows, and how the powders we press from are independently tested.",
  alternates: { canonical: '/learn' },
  openGraph: {
    title: 'Handling, Purity & Lab Testing — 7OHYEA',
    description:
      "How to store, handle and verify research-grade 7-hydroxymitragynine, what a certificate of analysis shows, and how the powders we press from are independently tested.",
    url: '/learn',
    type: 'website',
    // Next REPLACES the root layout's openGraph rather than merging it, so a
    // page that omits this shares with no image card at all. See seo.ts.
    images: [OG_IMAGE],
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
