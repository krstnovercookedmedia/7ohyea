// The site's navigation links, in one place.
//
// Extracted from Header because the mobile tab bar needs the same list. Two
// copies would drift, and the failure is quiet: a link added to the desktop
// header simply never appears on mobile, where ~99% of the traffic is.

export interface NavLink { href: string; label: string }

/** Primary destinations. These are the desktop header's top-level tabs. */
export const NAV_LINKS: NavLink[] = [
  { href: '/shop', label: 'Shop' },
  { href: '/learn', label: 'Handling & Purity' },
  { href: '/blog', label: 'Blog' },
  { href: '/about', label: 'About' },
];

/**
 * Secondary destinations — the desktop "More" dropdown, and the mobile sheet.
 *
 * Saved products are deliberately NOT here. The list lives in the account
 * (`/account` → Saved), because that's where it's actually kept: it syncs to the
 * account and follows the customer between devices. A second entry point in the
 * site nav advertised it as a public page and, for a signed-out visitor, led to
 * a list that only existed on that one browser. `/favorites` now redirects —
 * see RETIRED_ROUTES in redirects.ts.
 */
export const MORE_LINKS: NavLink[] = [
  { href: '/reviews', label: 'Customer Reviews' },
  { href: '/legality', label: 'Is 7OH Legal?' },
  { href: '/wholesale', label: 'Wholesale' },
  { href: '/shipping', label: 'Shipping & Returns' },
  { href: '/partner', label: 'Partner Program' },
  { href: '/contact', label: 'Contact' },
  { href: '/terms', label: 'Terms' },
];
