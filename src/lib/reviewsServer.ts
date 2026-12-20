import { createServiceClient } from './supabase';
import { aggregateFromRatings, aggregateRatings, type ReviewAggregate } from './reviewAggregate';
import type { ProductReview, ProductReviews, StoreReview } from './reviewTypes';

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

// ── Review LISTS, for the pages' first HTML ─────────────────────────────────
//
// 🔴 WHY THESE LIVE HERE (2026-12-21). `product/[id]/page.tsx` and
// `reviews/page.tsx` are client components that loaded their reviews in an
// effect, so the server-rendered HTML of every product page said "No reviews
// yet. Be the first." while the same page's JSON-LD (rendered on the server
// from `getReviewAggregate`) gave the real rating — 4.9 from 13 on cherry-30.
// `/reviews` served "Loading…" and nothing else. Google runs the JavaScript;
// most AI crawlers do not, so to them the store had no reviews at all.
//
// The layouts now read these and seed the pages, so the first paint already
// carries the reviews. ONE implementation, shared with `/api/reviews`: two
// copies of this query would eventually disagree about which reviews a product
// has — the `trackingUrl()` failure — and the API's answer is what the page
// swaps in on refresh.

/**
 * Approved reviews for one product, in the shape `/api/reviews?product_id=`
 * answers. THROWS on a failed read (the route turns that into its 500); a
 * caller that must not fail, like the layout, catches it.
 *
 * Tries the full field set (verified / helpful / owner reply / images) and falls
 * back to the base columns if those aren't migrated, so live reviews never break.
 */
export async function readProductReviews(productId: string): Promise<ProductReviews> {
  const supabase = createServiceClient();
  const EXT = 'id, name, role, rating, comment, created_at, verified, helpful_count, owner_reply, owner_reply_at, images';
  const BASE = 'id, name, role, rating, comment, created_at';
  const extRes = await supabase
    .from('reviews')
    .select(EXT)
    .eq('product_id', productId)
    .eq('approved', true)
    .order('created_at', { ascending: false });
  const res = extRes.error
    ? await supabase
        .from('reviews')
        .select(BASE)
        .eq('product_id', productId)
        .eq('approved', true)
        .order('created_at', { ascending: false })
    : extRes;
  if (res.error) throw new Error(res.error.message);

  // Normalize so the UI always has the fields, migrated or not.
  const rows = (res.data ?? []) as Array<Record<string, unknown>>;
  const reviews: ProductReview[] = rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    role: (r.role as string) ?? '',
    rating: Number(r.rating) || 0,
    comment: r.comment as string,
    created_at: r.created_at as string,
    verified: (r.verified as boolean) ?? true,
    helpful_count: Number(r.helpful_count) || 0,
    images: Array.isArray(r.images) ? (r.images as string[]) : [],
    owner_reply: (r.owner_reply as string | null) ?? null,
    owner_reply_at: (r.owner_reply_at as string | null) ?? null,
  }));
  const count = reviews.length;
  const avg = count > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / count : 0;
  const dist = [5, 4, 3, 2, 1].map(star => ({
    star,
    count: reviews.filter(r => r.rating === star).length,
  }));

  return { reviews, count, avg: Math.round(avg * 10) / 10, dist };
}

/**
 * Every approved review across all products, newest first, for `/reviews`.
 * `null` when the read failed — never `[]`, which would render "no reviews" on
 * a store that has 200 of them. Owner replies come along: how the store answers
 * is half the reason a reviews page is worth reading.
 */
export async function readAllApprovedReviews(): Promise<StoreReview[] | null> {
  try {
    const supabase = createServiceClient();
    const ALL = 'id, product_id, name, role, rating, comment, created_at, verified, helpful_count, owner_reply, owner_reply_at, images';
    const r = await supabase
      .from('reviews')
      .select(ALL)
      .eq('approved', true)
      .order('created_at', { ascending: false })
      .limit(200);
    if (r.error) return null;
    return (r.data ?? []) as StoreReview[];
  } catch {
    return null;
  }
}
