import type { Metadata } from 'next';

export const metadata: Metadata = {
  // Names the tab. The root layout's `default` is just "7OHYEA", which left the
  // admin tab indistinguishable from the storefront — and this is the tab most
  // likely to be sitting open beside several others. The `%s — 7OHYEA` template
  // makes it "Admin — 7OHYEA".
  title: 'Admin',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
