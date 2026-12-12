import type { ReactNode } from 'react';

// The page itself is a client component (it fetches on mount), so its metadata
// lives here — same arrangement as /shop and /product/[id].
export const metadata = {
  title: 'Customer Reviews and Our Replies',
  description: 'Published reviews from 7OHYEA customers on our research materials, with our replies to each one.',
  alternates: { canonical: '/reviews' },
};

export default function ReviewsLayout({ children }: { children: ReactNode }) {
  return children;
}
