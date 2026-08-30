// Paging for the blog index.
//
// Thirty-nine imported posts made the index a very long scroll — and, in tiles,
// thirteen rows of photographs before the newsletter card at the bottom.
//
// Kept as pure functions with no React in them for two reasons: the page number
// is decided in two places (the server reads `?page=`, the client moves between
// pages without a navigation) and those two must agree, and off-by-one paging
// is exactly the kind of thing that only shows up on the last page with a
// count nobody tested.

/** Cards per page. The featured post is the hero above this and isn't counted. */
export const POSTS_PER_PAGE = 10;

/**
 * How many pages `total` items need. Always at least 1.
 *
 * An empty list is one (empty) page rather than zero: `clampPage` divides the
 * range 1..pageCount, and a zero-page range has no valid page in it, so every
 * caller would need its own special case.
 */
export function pageCount(total: number, per: number = POSTS_PER_PAGE): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / Math.max(1, per)));
}

/**
 * A usable page number from whatever arrived.
 *
 * `?page=` is in the URL, so the input is anything at all — a word, a negative,
 * a float, `?page=2&page=3` (which Next hands over as an array), or a number
 * past the end because a post was unpublished since the link was shared. All of
 * it resolves to a real page rather than an empty grid, because an empty grid
 * on /blog?page=99 reads as a broken blog rather than a bad link.
 */
export function clampPage(raw: unknown, total: number, per: number = POSTS_PER_PAGE): number {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const n = Math.floor(Number(String(first ?? '1').trim()));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, pageCount(total, per));
}

/** The slice shown on `page`. Never mutates the input. */
export function pageSlice<T>(items: T[], page: number, per: number = POSTS_PER_PAGE): T[] {
  const p = clampPage(page, items.length, per);
  return items.slice((p - 1) * per, p * per);
}

/**
 * The URL for a page of the index.
 *
 * Page 1 is `/blog`, NOT `/blog?page=1`. Two URLs serving identical content is
 * the ordinary way a paginated listing ends up competing with itself in search
 * results, and this one is the site's main internal route to all 39 articles.
 */
export function pageHref(page: number): string {
  return page <= 1 ? '/blog' : `/blog?page=${page}`;
}

/**
 * The page numbers to show in the pager, with `0` standing for a gap.
 *
 * Always the first and last page, plus a window around the current one. Four
 * pages fit whole today; this keeps the control the same size if the blog
 * doubles, instead of growing a row of thirty buttons.
 */
export function pageNumbers(current: number, total: number, window = 1): number[] {
  const keep = new Set<number>([1, total]);
  for (let i = current - window; i <= current + window; i++) {
    if (i >= 1 && i <= total) keep.add(i);
  }

  const out: number[] = [];
  for (const n of [...keep].sort((a, b) => a - b)) {
    const prev = out[out.length - 1];
    // A gap standing for ONE page is worse than the page: it costs the same
    // width and can't be clicked. Four pages therefore render as 1 2 3 4, which
    // is what the blog has today.
    if (prev !== undefined && n - prev === 2) out.push(prev + 1);
    else if (prev !== undefined && n - prev > 2) out.push(0);
    out.push(n);
  }
  return out;
}
