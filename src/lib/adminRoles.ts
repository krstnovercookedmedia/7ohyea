import { GRANTABLE_SECTIONS } from './adminSections';

/**
 * Named roles for `/admin` → Users.
 *
 * The panel has always had per-section tick boxes and nothing above them, so
 * adding a staff member meant reading thirteen labels and deciding one at a
 * time — every time, for every person, with no way to see at a glance what
 * somebody had been given. A role answers "what is this person here to do?" in
 * one word and ticks the boxes that follow from it.
 *
 * 🔴 **DERIVED FROM `perms`, NOT STORED.** There is no `role` column and no
 * migration. `perms` stays the one source of truth — it is what
 * `sectionAllowed()` reads, and what is baked into the session token at login —
 * and the role is read back off it by `roleFor()`. A stored role could disagree
 * with the array beside it, and then the screen would say "Fulfilment" while
 * the panel enforced something else, with nothing to say which was right. Same
 * reasoning as `categoriesAreUseful()`: derive the label, don't add a setting
 * that has to be kept in step by hand.
 *
 * 🔑 **A role is a shortcut for ticking boxes and never a permission of its
 * own.** Every preset is filtered through `GRANTABLE_SECTIONS`, so picking one
 * cannot hand out `users` (an account that can edit permissions can grant
 * itself everything, which makes every other restriction decorative) or any
 * `DEV_SECTIONS` entry (not grantable to anybody, by design). The filter is not
 * belt-and-braces: without it this file becomes a second, quieter place where
 * the grantable set is decided.
 *
 * ⚠️ **Import-free apart from `adminSections`, which is itself import-free.**
 * The admin panel is a client component and renders the picker from here. Same
 * rule as `loyaltyAdmin.ts` / `upload.ts` / `shippingRates.ts`.
 */

export interface AdminRole {
  id: string;
  label: string;
  /** One line under the picker. The owner is choosing for a real person. */
  help: string;
  /** Sections this role grants, before the `GRANTABLE_SECTIONS` filter. */
  sections: string[];
}

/**
 * The id reported when a person's ticks match no preset.
 *
 * ⚠️ **Not an error state.** Every staff account that predates this screen has
 * hand-ticked permissions, and most of them will not match a preset exactly.
 * Calling that "Custom" is the honest answer and leaves the ticks alone;
 * snapping such an account to the nearest role would silently change what
 * somebody can see.
 */
export const CUSTOM_ROLE = 'custom';

/**
 * The NEW-USER form's opening state: nothing chosen yet.
 *
 * 🔴 It exists because `CUSTOM_ROLE` was standing in for it and the two mean
 * opposite things. `roleFor([])` matches no preset and answers `custom` —
 * right for that function, since it reports what a tick list adds up to — but
 * as a label on a blank form "Custom" claims the sections were chosen by hand
 * when none have been. It read as a settled choice, so the obvious path
 * through Add user (type the three fields, press the button) created an
 * account with no sections at all: it signs in, the sidebar is empty, and the
 * panel says "Nothing here".
 *
 * ⚠️ Never returned by `roleFor`, and never a saveable value — it is only what
 * the picker shows before a choice is made, so a `<select>` on it is refused
 * by the form rather than stored.
 */
export const NO_ROLE = '';

export const ADMIN_ROLES: AdminRole[] = [
  {
    id: 'manager',
    label: 'Manager',
    help: 'Everything except managing users.',
    // Deliberately NOT the same as the owner. `users` is excluded by
    // GRANTABLE_SECTIONS, so a manager cannot add an account or widen their own
    // access — that is the whole difference between this role and the owner,
    // and it is enforced by the filter rather than by this list being careful.
    sections: [...GRANTABLE_SECTIONS],
  },
  {
    id: 'fulfilment',
    label: 'Fulfilment',
    help: 'Packs and ships orders. Sees orders, stock and customer addresses.',
    sections: ['overview', 'orders', 'products', 'customers'],
  },
  {
    id: 'support',
    label: 'Customer support',
    help: 'Answers customers. Sees orders, chat, form inquiries and reviews.',
    sections: ['overview', 'orders', 'messages', 'customers', 'reviews'],
  },
  {
    id: 'marketing',
    label: 'Marketing',
    help: 'Blog, campaigns, subscribers, promotions and loyalty. No customer orders.',
    // No `orders` and no `customers`: this role writes to the shop's public
    // surfaces and does not need to open anybody's address or payment state.
    sections: ['overview', 'blog', 'campaigns', 'subscribers', 'promotions', 'emails', 'reviews', 'loyalty', 'reports'],
  },
];

/** Case-exact set comparison — `perms` is a set, stored as an array. */
function sameSet(a: string[], b: string[]): boolean {
  const x = new Set(a);
  const y = new Set(b);
  if (x.size !== y.size) return false;
  for (const v of x) if (!y.has(v)) return false;
  return true;
}

/**
 * The sections a role grants.
 *
 * 🔴 Filtered through `GRANTABLE_SECTIONS` on the way out, so a preset that
 * named `users` or a developer section would grant nothing extra rather than
 * quietly becoming a way around either exclusion. The API filters again on the
 * way in — this is the screen showing the truth, not the enforcement.
 */
export function permsForRole(id: string): string[] {
  const role = ADMIN_ROLES.find(r => r.id === id);
  if (!role) return [];
  return role.sections.filter(s => GRANTABLE_SECTIONS.includes(s));
}

/** The role these permissions add up to, or `CUSTOM_ROLE`. */
export function roleFor(perms: string[]): string {
  const have = (perms || []).filter(p => GRANTABLE_SECTIONS.includes(p));
  const match = ADMIN_ROLES.find(r => sameSet(permsForRole(r.id), have));
  return match ? match.id : CUSTOM_ROLE;
}

/** Display name for a role id, including the derived "Custom". */
export function roleLabel(id: string): string {
  return ADMIN_ROLES.find(r => r.id === id)?.label ?? 'Custom';
}

/** The line under the picker. Empty for Custom — there is nothing to promise. */
export function roleHelp(id: string): string {
  return ADMIN_ROLES.find(r => r.id === id)?.help ?? '';
}
