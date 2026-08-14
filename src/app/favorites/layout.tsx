import type { Metadata } from 'next';

// page.tsx is a client component and cannot export metadata; a layout beside it
// is a server component and can. Title is BARE — the root layout applies
// `template: '%s — 7OHYEA'`, so carrying the brand here renders it twice.

export const metadata: Metadata = {
  title: 'Saved Products',
  description: 'The 7OH tablets you saved to come back to.',
  // The list lives in the visitor's own browser, so this page has no content of
  // its own to rank and would only ever be an empty state in search results.
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
