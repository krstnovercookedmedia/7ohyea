'use client';

import { createContext, useContext } from 'react';
import type { Product } from '@/lib/products';
import type { StoreReview } from '@/lib/reviewTypes';

/**
 * 🔴 `/reviews`'s reviews and catalogue, read on the SERVER (2026-12-21).
 *
 * The page is a client component that fetched both on mount, so its
 * server-rendered HTML was a heading and "Loading…" — four words, on the one
 * page that gathers every approved review. Crawlers that don't run JavaScript
 * (most AI crawlers) saw a reviews page with no reviews. The layout reads both
 * and passes them here; the page still refreshes from the API afterwards.
 *
 * ⚠️ `rows` is null when the server read failed, never `[]`: an empty seed would
 * render "no reviews yet" on a store with 200 of them. Same rule as
 * ProductSeed.tsx.
 */
interface ReviewsSeed {
  rows: StoreReview[] | null;
  catalog: Product[] | null;
}

const ReviewsSeedContext = createContext<ReviewsSeed>({ rows: null, catalog: null });

export function ReviewsSeedProvider({ rows, catalog, children }: {
  rows: StoreReview[] | null;
  catalog: Product[] | null;
  children: React.ReactNode;
}) {
  return <ReviewsSeedContext.Provider value={{ rows, catalog }}>{children}</ReviewsSeedContext.Provider>;
}

export function useReviewsPageSeed(): ReviewsSeed {
  return useContext(ReviewsSeedContext);
}
