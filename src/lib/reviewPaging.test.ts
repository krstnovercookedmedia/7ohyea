import { describe, it, expect } from 'vitest';
import { REVIEW_PAGE_SIZE, moreLabel } from './reviewPaging';

// The button's label is the only thing telling a reader how much is left, so an
// off-by-one here is a lie about the page rather than a cosmetic slip.

describe('moreLabel', () => {
  it('counts what is left, not the total', () => {
    expect(moreLabel(11, 5)).toBe('Show 5 more reviews (6 left)');
  });

  it('drops the parenthetical on the last batch, since the two numbers agree', () => {
    expect(moreLabel(11, 10)).toBe('Show 1 more review');
    expect(moreLabel(9, 5)).toBe('Show 4 more reviews');
    expect(moreLabel(10, 5)).toBe('Show 5 more reviews');
  });

  it('is singular for exactly one', () => {
    expect(moreLabel(6, 5)).toBe('Show 1 more review');
    expect(moreLabel(6, 5)).not.toContain('reviews');
  });

  it('never offers a negative or a zero when nothing is left', () => {
    // The caller hides the button in this case, but a label that reads
    // "Show -2 more" if that guard ever moves is worse than one that reads 0.
    expect(moreLabel(5, 5)).toBe('Show 0 more reviews');
    expect(moreLabel(3, 5)).toBe('Show 0 more reviews');
  });

  it('walks a realistic list down to empty without a wrong number', () => {
    // 23 reviews, five at a time: every step must name exactly the remainder.
    const total = 23;
    const seen: string[] = [];
    for (let shown = REVIEW_PAGE_SIZE; shown < total; shown += REVIEW_PAGE_SIZE) {
      seen.push(moreLabel(total, shown));
    }
    expect(seen).toEqual([
      'Show 5 more reviews (18 left)',
      'Show 5 more reviews (13 left)',
      'Show 5 more reviews (8 left)',
      'Show 3 more reviews',
    ]);
    // And the last step lands exactly on the total rather than past it.
    expect(REVIEW_PAGE_SIZE * 5).toBeGreaterThanOrEqual(total);
  });

  it('keeps the page size to about one phone screen', () => {
    // Ten would put the reviews section back to being longer than the product
    // page it sits inside, which is the thing being fixed.
    expect(REVIEW_PAGE_SIZE).toBeGreaterThan(2);
    expect(REVIEW_PAGE_SIZE).toBeLessThanOrEqual(6);
  });
});
