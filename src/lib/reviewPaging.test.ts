import { describe, it, expect } from 'vitest';
import { REVIEW_PAGE_SIZE, pageCount, clampPage, pageSlice, pageLabel } from './reviewPaging';

// Numbered paging fails quietly: an out-of-range page renders an empty panel
// with working arrows and nothing explaining why. Every guard against that is
// arithmetic, so it is checked here rather than by looking at the page.

describe('pageCount', () => {
  it('counts partial pages', () => {
    expect(pageCount(11)).toBe(3);
    expect(pageCount(10)).toBe(2);
    expect(pageCount(1)).toBe(1);
  });

  it('is never zero, so "Page 1 of 0" cannot happen', () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(-3)).toBe(1);
    expect(pageCount(NaN)).toBe(1);
  });
});

describe('clampPage', () => {
  it('holds a page inside the list', () => {
    expect(clampPage(1, 11)).toBe(1);
    expect(clampPage(3, 11)).toBe(3);
  });

  it('pulls an overshoot back to the last page', () => {
    // The case that matters: sitting on page 3 of eleven reviews, then filtering
    // down to two. Without this the slice is empty and the panel goes blank.
    expect(clampPage(3, 2)).toBe(1);
    expect(clampPage(9, 11)).toBe(3);
  });

  it('refuses zero, negatives and nonsense', () => {
    expect(clampPage(0, 11)).toBe(1);
    expect(clampPage(-2, 11)).toBe(1);
    expect(clampPage(NaN, 11)).toBe(1);
    expect(clampPage(2.7, 11)).toBe(2);
  });
});

describe('pageSlice', () => {
  it('walks a list of 11 in three pages with nothing lost or repeated', () => {
    const items = Array.from({ length: 11 }, (_, i) => i);
    const seen = [1, 2, 3].flatMap(p => items.slice(...pageSlice(p, items.length)));
    expect(seen).toEqual(items);
  });

  it('does not read past the end on a partial last page', () => {
    expect(pageSlice(3, 11)).toEqual([10, 11]);
    expect(pageSlice(2, 7)).toEqual([5, 7]);
  });

  it('clamps rather than returning an empty window', () => {
    // slice(10, 15) on a 2-item list would be [] — a blank panel.
    expect(pageSlice(3, 2)).toEqual([0, 2]);
  });

  it('is empty only when the list is', () => {
    expect(pageSlice(1, 0)).toEqual([0, 0]);
  });
});

describe('pageLabel', () => {
  it('names the page when there is more than one', () => {
    expect(pageLabel(2, 11)).toBe('Page 2 of 3');
  });

  it('gives the count instead of a lone "Page 1 of 1"', () => {
    expect(pageLabel(1, 4)).toBe('4 reviews');
    expect(pageLabel(1, 1)).toBe('1 review');
  });

  it('reports the clamped page, matching what is on screen', () => {
    expect(pageLabel(9, 11)).toBe('Page 3 of 3');
  });
});

describe('page size', () => {
  it('stays about one phone screen', () => {
    // Ten would put the reviews section back to being longer than the product
    // page it sits inside, which is the thing being fixed.
    expect(REVIEW_PAGE_SIZE).toBeGreaterThan(2);
    expect(REVIEW_PAGE_SIZE).toBeLessThanOrEqual(6);
  });
});
