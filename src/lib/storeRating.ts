/**
 * The store-wide rating line shown in the cart ("4.9 from 136 reviews").
 *
 * 🔴 **Same source as /reviews, never a typed-in number.** /reviews reads
 * `/api/reviews?all=true` — every APPROVED review — and prints the mean to one
 * decimal and the row count. This reads the same endpoint and the same set, so
 * the cart can never quote a figure the page it links to contradicts. A
 * hard-coded "4.9 from 199" would go stale with the next review and is the
 * `products.rating` seeded-marketing trap in a new place.
 *
 * ⚠️ **"reviews", not "verified reviews".** /reviews counts every approved row
 * whether or not `verified` is set (the import deliberately carries unverified
 * ones — Michelle on lime-30). Saying "verified" over that count would be a
 * claim about a set it does not describe.
 *
 * Import-free apart from the pure aggregate helper: the cart is a client
 * component.
 */
import { aggregateFromRatings, type ReviewAggregate } from './reviewAggregate';

/** The endpoint /reviews reads. Exported so the test can pin the two together. */
export const STORE_RATING_SOURCE = '/api/reviews?all=true';

/** Aggregate over the /reviews payload, or null when there is nothing honest to show. */
export function storeRatingFrom(payload: unknown): ReviewAggregate | null {
  const rows = (payload as { reviews?: unknown })?.reviews;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return aggregateFromRatings(rows.map(r => (r as { rating?: unknown })?.rating));
}

/** "4.9 from 136 reviews" — one decimal always, singular for one. */
export function storeRatingLabel(r: ReviewAggregate): string {
  return `${r.average.toFixed(1)} from ${r.count} review${r.count === 1 ? '' : 's'}`;
}
