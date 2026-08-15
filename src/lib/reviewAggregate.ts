/**
 * Turning approved review rows into a rating per product.
 *
 * Extracted so the number under a shop card, the number on a product page and
 * the `aggregateRating` in that page's JSON-LD are all computed by one function.
 * Two implementations that round differently would publish 4.6 to Google while
 * showing 4.7 on the page — a discrepancy nobody would ever look for.
 *
 * ⚠️ It reads REVIEW ROWS, never `products.rating` / `products.reviews`. Those
 * are seeded marketing values (4.8 from 47 reviews) and presenting them as real
 * review data is snippet spam, which costs the whole site's rich results. A
 * product with no approved reviews gets no entry here, and every caller must
 * treat "no entry" as "no rating" rather than substituting anything.
 */

export interface ReviewAggregate {
  count: number;
  /** Mean of the approved ratings, to one decimal place. */
  average: number;
}

interface RatingRow {
  product_id?: unknown;
  rating?: unknown;
}

/** One product's aggregate from its rating values, or null if none are usable. */
export function aggregateFromRatings(ratings: unknown[]): ReviewAggregate | null {
  // A row with a null, zero or non-numeric rating contributes nothing. Counting
  // it would drag the average down toward a score nobody gave.
  const usable = ratings
    .map(r => Number(r))
    .filter(n => Number.isFinite(n) && n > 0 && n <= 5);
  if (!usable.length) return null;

  const average = usable.reduce((sum, n) => sum + n, 0) / usable.length;
  return { count: usable.length, average: Math.round(average * 10) / 10 };
}

/** Aggregates keyed by product id. Products with no usable rating are absent. */
export function aggregateRatings(rows: RatingRow[]): Record<string, ReviewAggregate> {
  const byProduct = new Map<string, unknown[]>();
  for (const row of rows) {
    const id = typeof row?.product_id === 'string' ? row.product_id : null;
    if (!id) continue;
    const list = byProduct.get(id) ?? [];
    list.push(row.rating);
    byProduct.set(id, list);
  }

  const out: Record<string, ReviewAggregate> = {};
  for (const [id, ratings] of byProduct) {
    const agg = aggregateFromRatings(ratings);
    if (agg) out[id] = agg;
  }
  return out;
}
