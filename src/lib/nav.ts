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

/**
 * The destinations the mobile tab bar already carries — see BottomNav.
 *
 * Kept here rather than in BottomNav because the menu sheet is what needs to
 * know: `nav.test.ts` asserts this matches the bar's actual tabs, so adding or
 * moving a tab can't leave the two disagreeing.
 */
export const BOTTOM_NAV_HREFS = ['/shop', '/cart', '/account'];

/**
 * What the mobile menu sheet lists.
 *
 * Everything the tab bar already carries is filtered out. The sheet opens from
 * that bar and covers it, so a "Shop" row sat directly above a Shop tab, and
 * "Cart" and "My account" buttons at the bottom repeated two more of them — four
 * of the sheet's rows led somewhere already one tap away, pushing the pages that
 * are ONLY reachable from here (Wholesale, Shipping, Terms…) further down.
 *
 * The desktop header is unaffected: it has no tab bar, so it still renders
 * NAV_LINKS and MORE_LINKS whole.
 */
export const SHEET_LINKS: NavLink[] = [...NAV_LINKS, ...MORE_LINKS]
  .filter(l => !BOTTOM_NAV_HREFS.includes(l.href));
