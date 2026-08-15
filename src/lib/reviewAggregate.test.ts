import { describe, it, expect } from 'vitest';
import { aggregateFromRatings, aggregateRatings } from './reviewAggregate';

// This is the number shown under a shop card, on a product page, and published
// to Google as aggregateRating. It has to be the real one and it has to be the
// SAME one in all three places — a rating that disagrees with its own structured
// data is the kind of thing nobody thinks to check.

describe('aggregateFromRatings', () => {
  it('averages and counts', () => {
    expect(aggregateFromRatings([5, 4, 5])).toEqual({ count: 3, average: 4.7 });
  });

  it('rounds to one decimal, the same way the JSON-LD does', () => {
    // 4.6 exactly, matching the imported Mint reviews (5 rows, stated avg 4.60).
    expect(aggregateFromRatings([5, 5, 5, 4, 4])).toEqual({ count: 5, average: 4.6 });
  });

  it('returns null when there is nothing to show', () => {
    // Null, never a default: the caller renders no stars, which is true. A
    // fallback to products.rating here would publish a seeded marketing number
    // as a real review score.
    expect(aggregateFromRatings([])).toBeNull();
    expect(aggregateFromRatings([null, undefined, 'x', 0])).toBeNull();
  });

  it('ignores unusable ratings instead of counting them as zero', () => {
    // A null rating counted as 0 would drag a 5.0 product down to 2.5 — a score
    // no customer gave, on a product they all liked.
    expect(aggregateFromRatings([5, null, 5])).toEqual({ count: 2, average: 5 });
    expect(aggregateFromRatings([5, 0, 5])).toEqual({ count: 2, average: 5 });
  });

  it('rejects out-of-range values rather than letting them skew the mean', () => {
    expect(aggregateFromRatings([5, 100])).toEqual({ count: 1, average: 5 });
    expect(aggregateFromRatings([5, -3])).toEqual({ count: 1, average: 5 });
  });

  it('accepts numeric strings, since the client may send them that way', () => {
    expect(aggregateFromRatings(['5', '4'])).toEqual({ count: 2, average: 4.5 });
  });
});

describe('aggregateRatings', () => {
  it('groups by product', () => {
    expect(aggregateRatings([
      { product_id: 'mint', rating: 5 },
      { product_id: 'mint', rating: 4 },
      { product_id: 'mojito', rating: 5 },
    ])).toEqual({
      mint:   { count: 2, average: 4.5 },
      mojito: { count: 1, average: 5 },
    });
  });

  it('omits a product with no usable rating rather than giving it a zero', () => {
    // Absent means "no rating", which is what a card checks. An entry with
    // average 0 would render an empty five-star row as though it were a verdict.
    const out = aggregateRatings([{ product_id: 'mint', rating: null }]);
    expect(out.mint).toBeUndefined();
    expect(out).toEqual({});
  });

  it('skips rows with no product id', () => {
    expect(aggregateRatings([{ rating: 5 }, { product_id: 42, rating: 5 }])).toEqual({});
  });

  it('handles an empty table — the state most products are in', () => {
    expect(aggregateRatings([])).toEqual({});
  });

  it('matches the single-product path exactly, for the same rows', () => {
    // The guard against the shop grid and the product page's structured data
    // drifting apart: both must come out of the same arithmetic.
    const ratings = [5, 5, 5, 4, 4];
    const rows = ratings.map(rating => ({ product_id: 'mint', rating }));
    expect(aggregateRatings(rows).mint).toEqual(aggregateFromRatings(ratings));
  });
});
