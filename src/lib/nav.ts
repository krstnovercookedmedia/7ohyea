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

/** Secondary destinations — the desktop "More" dropdown, and the mobile sheet. */
export const MORE_LINKS: NavLink[] = [
  { href: '/favorites', label: 'Saved Products' },
  { href: '/reviews', label: 'Customer Reviews' },
  { href: '/legality', label: 'Is 7OH Legal?' },
  { href: '/wholesale', label: 'Wholesale' },
  { href: '/shipping', label: 'Shipping & Returns' },
  { href: '/partner', label: 'Partner Program' },
  { href: '/contact', label: 'Contact' },
  { href: '/terms', label: 'Terms' },
];
