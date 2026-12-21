import type { ReactNode } from 'react';
import { OG_IMAGE } from '@/lib/seo';
import { readAllApprovedReviews } from '@/lib/reviewsServer';
import { getProducts } from '@/lib/productsServer';
import { ReviewsSeedProvider } from '@/components/ReviewsSeed';

// force-dynamic: the reviews are read through Supabase's own client, not a
// Next-instrumented fetch, so `revalidate` alone would freeze them at build
// time — the reason sitemap.ts and the blog pages are dynamic too. A review
// approved in /admin must appear here without a deploy.
export const dynamic = 'force-dynamic';

// The page itself is a client component (it fetches on mount), so its metadata
// lives here — same arrangement as /shop and /product/[id].
export const metadata = {
  title: 'Customer Reviews and Our Replies',
  description: 'Published reviews from 7OHYEA customers on our research materials, with our replies to each one.',
  alternates: { canonical: '/reviews' },
  // Next replaces the root openGraph wholesale, so without this block the
  // page shared the home page's og:url (Dec 21 audit). Images are required.
  openGraph: { title: 'Customer Reviews — 7OHYEA', description: 'Published reviews from 7OHYEA customers on our research materials, with our replies to each one.', url: '/reviews', type: 'website', images: [OG_IMAGE] },
};

// 🔴 Reads the reviews on the server and seeds the page (2026-12-21), so the
// first HTML carries them instead of "Loading…". See ReviewsSeed.tsx.
export default async function ReviewsLayout({ children }: { children: ReactNode }) {
  const [rows, catalog] = await Promise.all([readAllApprovedReviews(), getProducts()]);
  return <ReviewsSeedProvider rows={rows} catalog={catalog}>{children}</ReviewsSeedProvider>;
}
