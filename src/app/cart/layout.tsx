import type { Metadata } from 'next';

// page.tsx is a client component, so it cannot export metadata. A layout beside
// it is a server component and can — the same arrangement /shop uses, and it
// avoids refactoring a working page just to describe it.
//
// Titles are BARE. The root layout applies `template: '%s — 7OHYEA'`, so any
// title carrying the brand renders it twice. og:title is not templated, so that
// one does carry it.

export const metadata: Metadata = {
  title: 'Your Cart',
  description:
    "Review your order before checkout.",
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
