'use client';

import { pageCount, clampPage, pageLabel } from '@/lib/reviewPaging';

/**
 * Previous / Next for a review list, shared by the product page and /reviews.
 *
 * Notes that are load-bearing rather than decorative:
 *
 * • **It scrolls back to the top of the list on every change.** This is the whole
 *   reason numbered paging is more work than appending: without it, tapping Next
 *   on a phone leaves you looking at the middle of page 2, or at the review form
 *   below it, with no sign anything happened. The caller passes the element to
 *   scroll to; `scroll-margin-top` on that element keeps it clear of the sticky
 *   header.
 *
 * • **The buttons are `disabled` at the ends, not hidden.** Controls that vanish
 *   move everything under them, and on the last page that means the tap you were
 *   about to make lands on whatever slid up into its place.
 *
 * • `aria-label` on each button and `aria-live` on the label, so a screen reader
 *   is told the page changed. "Previous" and "Next" alone say nothing about what
 *   they page through when there is more than one list on a page.
 */
export default function ReviewPager({
  page,
  total,
  onChange,
  scrollTo,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
  /** Scrolled into view after a page change. Usually the list container. */
  scrollTo?: React.RefObject<HTMLElement | null>;
}) {
  const last = pageCount(total);
  if (last <= 1) return null;

  const current = clampPage(page, total);

  const go = (next: number) => {
    const target = clampPage(next, total);
    if (target === current) return;
    onChange(target);
    scrollTo?.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const arrow: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    background: 'none', border: 0, padding: '10px 12px',
    // 44px tall including padding — these are the smallest tap targets in the
    // section and sit next to each other.
    minHeight: 44,
    fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 600,
    color: 'var(--forest)', cursor: 'pointer',
  };
  const off: React.CSSProperties = { ...arrow, color: 'var(--ink-4)', cursor: 'default', opacity: 0.55 };

  return (
    <nav
      aria-label="Reviews pages"
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        gap: 10, flexWrap: 'wrap', marginTop: 6,
      }}
    >
      <button
        type="button"
        onClick={() => go(current - 1)}
        disabled={current === 1}
        aria-label="Previous page of reviews"
        style={current === 1 ? off : arrow}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        Previous
      </button>

      <span aria-live="polite" style={{ fontSize: 13, color: 'var(--ink-3)', minWidth: 92, textAlign: 'center' }}>
        {pageLabel(current, total)}
      </span>

      <button
        type="button"
        onClick={() => go(current + 1)}
        disabled={current === last}
        aria-label="Next page of reviews"
        style={current === last ? off : arrow}
      >
        Next
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 18l6-6-6-6" />
        </svg>
      </button>
    </nav>
  );
}
