/**
 * Which sections exist in /admin, and which ones the owner flag does not imply.
 *
 * ⚠️ **This file must stay free of `node:` imports**, and that is why it exists
 * separately from `admin-auth.ts` at all. The admin panel is a client component
 * and needs these lists to decide which tabs to render; `admin-auth.ts` imports
 * `crypto` for token signing, so importing the lists from there would either
 * fail the build or ship a crypto polyfill to every visitor. Same split, and the
 * same reason, as `uploadKey.ts` vs `upload.ts` and `shippingRates.ts` vs
 * `shipping.ts`. Enforced by the shared grep test in `upload.test.ts`.
 *
 * `admin-auth.ts` re-exports these so the server has one source too — the panel
 * showing a tab the route then refuses is a worse outcome than either alone.
 */

/** Every ordinary section. The owner's token carries exactly this list. */
export const ALL_SECTIONS = [
  'overview', 'orders', 'messages', 'customers', 'products', 'promotions',
  'reviews', 'blog', 'emails', 'campaigns', 'reports', 'subscribers',
  'loyalty', 'users',
];

/**
 * Developer sections: granted by name, never implied by `owner`.
 *
 * Owner's decision (2026-09-02) — the carrier diagnostics and the error log are
 * developer surfaces, not shop surfaces, and should not sit in the owner's daily
 * admin.
 *
 * 🔴 They are **absent from `ALL_SECTIONS`** rather than listed in it, and that
 * is the mechanism rather than an oversight. The owner's session carries
 * `perms: ALL_SECTIONS`, so anything in that array is reachable by the owner by
 * construction. Holding a section back means keeping it out of that list *and*
 * skipping the `owner ||` shortcut wherever permission is checked.
 *
 * They are not grantable either — see GRANTABLE_SECTIONS. The single way in is
 * the separate `DEVELOPER_PASSWORD` login, which yields a session holding
 * exactly this list and nothing else.
 *
 * ⚠️ **Nothing an owner or staff member can reach may mention that this role
 * exists** (owner's instruction, 2026-09-02). No login hint, no "ask the
 * developer" empty state, no tickbox. `devhome` is the developer's own landing
 * view, which is why it lives here rather than reusing `overview` — that one
 * belongs to the owner and the developer must not hold it.
 */
export const DEV_SECTIONS = ['devhome', 'shipping', 'errors'];

/**
 * What the Users tab may tick on for a staff account.
 *
 * `users` is excluded — an account that can edit permissions can grant itself
 * everything, which makes every other restriction decorative.
 *
 * 🔴 The DEVELOPER sections are excluded too, and deliberately: they are not
 * grantable to anybody. The only way to hold them is to sign in with
 * `DEVELOPER_PASSWORD`, which lives in the hosting environment rather than in a
 * row anyone with the Users tab could edit. A tickbox would put the store's
 * diagnostics one mis-click away from a staff account, and would let whoever
 * holds Users hand them out.
 */
export const GRANTABLE_SECTIONS = ALL_SECTIONS.filter(s => s !== 'users');

/** True when `owner` alone is not enough to reach this section. */
export function isDevSection(section: string): boolean {
  return DEV_SECTIONS.includes(section);
}

/**
 * The one permission rule, shared by the panel and the API.
 *
 * Two copies of this drifted apart is precisely the failure worth designing out:
 * a tab the panel renders and the route then answers 401 to reads as a broken
 * admin, and the reverse — a route that allows what the panel hides — is a
 * permission that only looks enforced.
 */
export function sectionAllowed(section: string, perms: string[], owner: boolean): boolean {
  if (isDevSection(section)) return perms.includes(section);
  return owner || perms.includes(section);
}
