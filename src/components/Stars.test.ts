import { describe, it, expect } from 'vitest';
import { starFillPercent } from './Stars';

// The fill percentage is what makes a 4.5 average draw four and a half stars
// instead of five. Both previous copies of this component used Math.round, so
// 4.5 rendered as a full five — overstating a rating, in a codebase that
// otherwise refuses to publish one it can't substantiate.

describe('starFillPercent', () => {
  it('maps a rating onto the width of the five-star row', () => {
    expect(starFillPercent(0)).toBe(0);
    expect(starFillPercent(5)).toBe(100);
    expect(starFillPercent(2.5)).toBe(50);
  });

  it('renders halves as halves rather than rounding up', () => {
    // The exact case that was wrong: 4.5 out of 5 is 90% of the row.
    expect(starFillPercent(4.5)).toBe(90);
    expect(starFillPercent(3.5)).toBe(70);
  });

  it('handles ratings that are not neat halves', () => {
    expect(starFillPercent(4.2)).toBeCloseTo(84, 5);
    expect(starFillPercent(4.8)).toBeCloseTo(96, 5);
  });

  it('clamps out-of-range values instead of overflowing the row', () => {
    // A width above 100% would spill filled stars past the outlines.
    expect(starFillPercent(7)).toBe(100);
    expect(starFillPercent(-2)).toBe(0);
  });

  it('treats junk as zero rather than NaN', () => {
    // NaN would reach the DOM as width:"NaN%", which the browser drops — leaving
    // a full row of filled stars, the worst possible default for a rating.
    expect(starFillPercent(NaN)).toBe(0);
    expect(starFillPercent(undefined as unknown as number)).toBe(0);
    expect(starFillPercent('x' as unknown as number)).toBe(0);
  });
});
