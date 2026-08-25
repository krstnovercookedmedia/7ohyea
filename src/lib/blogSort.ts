// Sorting helpers for the blog index.
//
// The posts carry no real date column. `date_label` is a human string the owner
// types in the admin ("May 2026"), and `read` is another one ("6 min"). Sorting
// on those as text is wrong in a way that looks right: "Apr 2026" sorts before
// "Dec 2025" alphabetically, so a year boundary silently reverses the order, and
// "10 min" sorts before "4 min" because "1" < "4".
//
// Both parsers therefore return a number, and both return NaN rather than a
// guess when they can't read the value — the callers push NaN to the end so an
// unreadable label can never take the top slot in "Newest first".

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/**
 * A sortable timestamp for a post's date label, or NaN if it isn't readable.
 *
 * Deliberately tolerant, because these are typed by hand and the old Wix posts
 * being imported use their own format. Recognised:
 *   2026-05-12 · 2026-05 · May 2026 · 12 May 2026 · May 12, 2026 · September 2026
 * Day-level precision is kept when present so two posts in one month still order
 * correctly; a bare month is treated as the 1st.
 */
export function postTime(label: string | null | undefined): number {
  const s = String(label ?? '').trim();
  if (!s) return NaN;

  // ISO first: 2026-05-12 or 2026-05
  const iso = s.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, iso[3] ? +iso[3] : 1);

  const month = s.match(/[a-z]{3,}/i);
  const year = s.match(/\b(\d{4})\b/);
  if (!month || !year) return NaN;
  const m = MONTHS[month[0].slice(0, 3).toLowerCase()];
  if (m === undefined) return NaN;

  // A day is any 1–2 digit number that isn't part of the year.
  const day = s.replace(year[0], ' ').match(/\b(\d{1,2})\b/);
  return Date.UTC(+year[1], m, day ? +day[1] : 1);
}

/**
 * Minutes from a reading-time label ("6 min"), or NaN.
 *
 * Takes the FIRST number, so "10 min" is 10 rather than 1 — the failure a
 * text sort produces.
 */
export function readMinutes(read: string | null | undefined): number {
  const m = String(read ?? '').match(/\d+/);
  return m ? +m[0] : NaN;
}

export type BlogSort = 'featured' | 'newest' | 'oldest' | 'quickest' | 'az';

export const BLOG_SORTS: { value: BlogSort; label: string }[] = [
  { value: 'featured', label: 'Featured' },
  { value: 'newest',   label: 'Newest first' },
  { value: 'oldest',   label: 'Oldest first' },
  { value: 'quickest', label: 'Quickest read' },
  { value: 'az',       label: 'A–Z' },
];

interface Sortable { title: string; date: string; read: string }

/**
 * Order posts for display. Never mutates the input.
 *
 * 'featured' returns the array untouched — that is the order the admin set with
 * sort_order, and it stays the default so adding this control doesn't silently
 * rearrange a curated page.
 *
 * Unreadable dates and reading times sort to the END regardless of direction.
 * Treating NaN as 0 would date a post to 1970 and park it at the top of "Oldest
 * first", which reads as a bug in the page rather than a bad label.
 */
export function sortPosts<T extends Sortable>(posts: T[], sort: BlogSort): T[] {
  if (sort === 'featured') return posts;
  const out = [...posts];

  const byNumber = (get: (p: T) => number, dir: 1 | -1) =>
    out.sort((a, b) => {
      const x = get(a), y = get(b);
      if (Number.isNaN(x) && Number.isNaN(y)) return 0;
      if (Number.isNaN(x)) return 1;
      if (Number.isNaN(y)) return -1;
      return (x - y) * dir;
    });

  if (sort === 'newest')   return byNumber(p => postTime(p.date), -1);
  if (sort === 'oldest')   return byNumber(p => postTime(p.date), 1);
  if (sort === 'quickest') return byNumber(p => readMinutes(p.read), 1);
  // localeCompare so accented titles order sensibly rather than by code point.
  return out.sort((a, b) => a.title.localeCompare(b.title, 'en'));
}
