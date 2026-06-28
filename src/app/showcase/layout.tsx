import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Showcase — 7OHYEA',
  description: 'A bold, animated flagship product experience — demo concept.',
  robots: { index: false, follow: false },
};

export default function ShowcaseLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
