import type { Metadata } from 'next';

// page.tsx is a client component (it clears the cart on mount), so it cannot
// export metadata. A layout beside it is a server component and can — the same
// arrangement /cart and /shop use.
//
// 🔴 Without this the page inherited the ROOT metadata, whose `title.default`
// is the home page's head term — so a customer who had just paid saw a tab
// reading "Buy 7oh Canada | Buy MGM 15 Canada". It was the only page.tsx in the
// app with no metadata of its own.
//
// Titles are BARE. The root layout applies `template: '%s — 7OHYEA'`, so any
// title carrying the brand renders it twice.
//
// ⚠️ `index: false` even though `robots.ts` already disallows `/checkout`, and
// the two are not redundant in the way they look: robots.txt governs whether a
// URL is *read*, this governs whether it is *listed*, and a URL that is only
// disallowed can still be indexed from an external link with no snippet. Same
// belt-and-braces pair `/cart` carries. `follow: true` so the links out of the
// page are still worth something.
//
// 🔑 This page is reachable ONLY by an outside redirect — our own flow shows
// payment instructions on /cart and never links here. It is kept because an
// external processor's "redirect after payment" setting may still point at it,
// and a 404 for someone who has just paid is worse than a spare page.

export const metadata: Metadata = {
  title: 'Payment Received',
  description: 'Your payment has been received. Your order is being processed.',
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
