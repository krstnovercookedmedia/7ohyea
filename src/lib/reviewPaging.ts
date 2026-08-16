/**
 * Paging for the two review lists — the product page and /reviews.
 *
 * Both used to render every review they had. Invisible at four reviews per
 * product; not invisible at eleven, where the reviews section grew longer than
 * the rest of the product page put together and everything below it — the review
 * form included — sat behind a long scroll through other people's opinions.
 * /reviews is the worse case, since it collects every approved review across
 * every product and has no upper bound at all.
 *
 * Five per page is roughly one phone screen, which is the point.
 */
export const REVIEW_PAGE_SIZE = 5;

/** Total pages for a list. Always at least 1, so "Page 1 of 1" reads correctly. */
export function pageCount(total: number, size: number = REVIEW_PAGE_SIZE): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / size));
}

/**
 * The page actually safe to render.
 *
 * Derived at render rather than corrected in an effect, because the page number
 * outlives the list it indexes: filter eleven reviews down to two while sitting
 * on page 3 and the slice is empty — a blank panel with working Previous/Next
 * and nothing to say why. Callers still reset to 1 when the filter or sort
 * changes; this is the backstop for everything else that can shorten a list,
 * including the reviews simply arriving after first paint.
 */
export function clampPage(page: number, total: number, size: number = REVIEW_PAGE_SIZE): number {
  const last = pageCount(total, size);
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.floor(page)), last);
}

/** The slice bounds for a page, already clamped. */
export function pageSlice(page: number, total: number, size: number = REVIEW_PAGE_SIZE): [number, number] {
  const p = clampPage(page, total, size);
  const start = (p - 1) * size;
  return [start, Math.min(start + size, Math.max(0, total))];
}

/**
 * "Page 2 of 3", or the item range when there is only one page.
 *
 * A lone "Page 1 of 1" beside two dead arrows tells the reader nothing; the
 * count does.
 */
export function pageLabel(page: number, total: number, size: number = REVIEW_PAGE_SIZE): string {
  const last = pageCount(total, size);
  if (last === 1) return `${total} review${total === 1 ? '' : 's'}`;
  return `Page ${clampPage(page, total, size)} of ${last}`;
}
