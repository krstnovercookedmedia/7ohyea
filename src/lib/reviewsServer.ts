import { createServiceClient } from './supabase';
import { aggregateFromRatings, aggregateRatings, type ReviewAggregate } from './reviewAggregate';

// Real review aggregates, read from the database.
//
// WHY THIS EXISTS, and why it must not use products.rating / products.reviews:
// the static catalogue seeds marketing values (e.g. `rating: 4.8, reviews: 47`)
// while the reviews table holds the genuine, admin-approved rows. Emitting the
// seeded numbers as schema.org aggregateRating tells Google a product has 47
// reviews when it has none — that's review-snippet spam, and the penalty lands on
// the whole site's rich results, not just one page.
//
// So this reads the reviews table and nothing else. If it can't, the caller omits
// aggregateRating entirely: no rating in search results is a small loss, a
// fabricated one is a real risk. The same rule governs the stars on a shop card.
//
// The arithmetic lives in reviewAggregate.ts, shared with the shop grid, so a
// product page and its own structured data can't round to different numbers.

export type { ReviewAggregate } from './reviewAggregate';

/**
 * Approved reviews for a product, or null when there are none / the read failed.
 *
 * Fails to null rather than throwing — metadata generation must not take a page
 * down because the reviews query hiccuped.
 */
export async function getReviewAggregate(productId: string): Promise<ReviewAggregate | null> {
  try {
    const sb = createServiceClient();
    const { data, error } = await sb
      .from('reviews')
      .select('rating')
      .eq('product_id', productId)
      .eq('approved', true);

    if (error || !data?.length) return null;
    return aggregateFromRatings(data.map(r => r.rating));
  } catch {
    return null;
  }
}

/**
 * Every product's aggregate in one read, for the shop grid.
 *
 * One query rather than one per card: the shop renders 13 products and the home
 * page and city pages render more of the same component, so a per-card fetch
 * would be a dozen round trips to draw a row of stars.
 *
 * Fails to `{}` — an empty map means "no ratings known", which every caller
 * already has to handle, since most products genuinely have no reviews yet.
 */
export async function getAllReviewAggregates(): Promise<Record<string, ReviewAggregate>> {
  try {
    const sb = createServiceClient();
    const { data, error } = await sb
      .from('reviews')
      .select('product_id, rating')
      .eq('approved', true);

    if (error || !data?.length) return {};
    return aggregateRatings(data);
  } catch {
    return {};
  }
}
