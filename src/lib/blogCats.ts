/**
 * The category chips on /blog.
 *
 * These used to be a hardcoded array. That was fine while the six posts in the
 * codebase were the only posts, and wrong the moment /admin could write one:
 * the new-article form defaults `cat` to "General", which was not in the list,
 * so a post created with the defaults showed up under "All" and then vanished
 * the instant any chip was clicked — with no chip of its own to get it back.
 * The category printed on its own card was a dead end.
 *
 * Derived from the posts instead, so a chip exists for exactly the categories
 * that exist.
 */

/**
 * Preferred order for the categories the site shipped with. Alphabetical would
 * reshuffle the row for no reason and put "Practical" before "Science"; this
 * keeps the familiar order stable and appends anything new after it, in the
 * order the posts themselves came back (which is the admin's sort_order).
 */
export const KNOWN_BLOG_CATS = [
  'Science', 'Responsible use', 'Transparency', 'Wellness', 'Practical',
] as const;

export const ALL_CATS = 'All';

export function blogCategories(posts: { cat?: string | null }[]): string[] {
  const present = new Set<string>();
  for (const p of posts) {
    const c = p.cat?.trim();
    // A post with no category still renders; it just doesn't earn a chip.
    if (c) present.add(c);
  }

  const known = KNOWN_BLOG_CATS.filter(c => present.has(c));
  const extra: string[] = [];
  for (const p of posts) {
    const c = p.cat?.trim();
    if (!c || (KNOWN_BLOG_CATS as readonly string[]).includes(c)) continue;
    if (!extra.includes(c)) extra.push(c);
  }

  return [ALL_CATS, ...known, ...extra];
}

/**
 * Whether the categories are worth putting on screen at all.
 *
 * True once the posts don't all share one category.
 *
 * All 39 imported Wix articles came in as "General" — the admin form's default,
 * since Wix's own categories weren't in the export. That left a filter row
 * holding two chips that select the same 38 posts, and a "General" badge on
 * every card that distinguished it from nothing. A label every item carries is
 * not a label.
 *
 * Deliberately a **derived** answer and not a setting: the moment a post is
 * given a real category in /admin, the chips and the badges come back on their
 * own. Nothing to remember to switch on later, and nothing to switch off again
 * if the categories are ever cleared.
 */
export function categoriesAreUseful(posts: { cat?: string | null }[]): boolean {
  const seen = new Set<string>();
  for (const p of posts) {
    const c = p.cat?.trim();
    if (c) seen.add(c);
    if (seen.size > 1) return true;
  }
  return false;
}
