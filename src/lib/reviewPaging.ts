/**
 * How many reviews to show before asking for more.
 *
 * The product page and /reviews both rendered every review they had. That was
 * invisible at four reviews per product and stopped being invisible at eleven:
 * the reviews section grew longer than the rest of the product page put
 * together, and on a phone — which is ~99% of this store's traffic — everything
 * below it became unreachable without a long scroll past other people's opinions.
 *
 * Five, not ten: five reviews is roughly one phone screen, which is the point.
 * Anyone who wants more asks for more, and asking is one tap.
 *
 * "Show more" rather than numbered pages, deliberately:
 *   • numbered pages need a scroll-to-top on every change or the reader lands
 *     mid-list, and getting that wrong on a phone is worse than not having it;
 *   • the product page's list is filtered and sorted, and a page number has to
 *     be reset whenever either changes — a rule that is easy to write and easy
 *     to forget, and when it is forgotten you get an empty page 3 with no
 *     explanation;
 *   • appending keeps everything already read on screen, so nothing the reader
 *     was part-way through disappears.
 */
export const REVIEW_PAGE_SIZE = 5;

/**
 * The label for the "show more" button.
 *
 * Says how many are left rather than "Show more", because a count tells the
 * reader whether it is worth the tap — "6 more" and "94 more" deserve different
 * decisions, and a bare "Show more" hides which one they are looking at.
 */
export function moreLabel(total: number, shown: number): string {
  const rest = Math.max(0, total - shown);
  const next = Math.min(rest, REVIEW_PAGE_SIZE);
  return rest > next
    ? `Show ${next} more reviews (${rest} left)`
    : `Show ${rest} more review${rest === 1 ? '' : 's'}`;
}
