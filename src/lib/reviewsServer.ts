import { createServiceClient } from './supabase';

// Real review aggregates, for structured data.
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
// fabricated one is a real risk.

export interface ReviewAggregate {
  count: number;
  average: number;
}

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

    const ratings = data
      .map(r => Number(r.rating))
      .filter(n => Number.isFinite(n) && n > 0);
    if (!ratings.length) return null;

    const average = ratings.reduce((s, n) => s + n, 0) / ratings.length;
    return { count: ratings.length, average: Math.round(average * 10) / 10 };
  } catch {
    return null;
  }
}
