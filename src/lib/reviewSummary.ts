'use client';

import { useEffect, useState } from 'react';
import { fetchWithTimeout } from './fetchTimeout';
import type { ReviewAggregate } from './reviewAggregate';

/**
 * Ratings for every product, fetched once per page load however many cards ask.
 *
 * ProductCard renders on `/shop`, `/`, `/cities/[city]` and the related and
 * recently-viewed rails — a dozen or more instances on a page. A fetch inside
 * the component would be a dozen identical requests, so the promise is cached at
 * module level and every card awaits the same one.
 *
 * Failure is silent and returns `{}`: a missing rating renders as no stars,
 * which is the same thing a product with no reviews shows. A grid must not break
 * because the reviews query hiccuped.
 */

export type ReviewSummary = Record<string, ReviewAggregate>;

let cached: Promise<ReviewSummary> | null = null;

/** Fetch (or reuse) the ratings map. Exported for tests and for prefetching. */
export function loadReviewSummary(): Promise<ReviewSummary> {
  if (!cached) {
    cached = fetchWithTimeout('/api/reviews?summary=true')
      .then(r => (r.ok ? r.json() : { summary: {} }))
      .then(d => (d?.summary && typeof d.summary === 'object' ? d.summary as ReviewSummary : {}))
      .catch(() => ({}));
  }
  return cached;
}

/** Clears the module cache. Tests only — a page load should fetch exactly once. */
export function resetReviewSummary(): void {
  cached = null;
}

/**
 * The ratings map, empty until it arrives.
 *
 * Starts empty on purpose rather than undefined: these components are statically
 * prerendered, so the first client render has to match the server's HTML, which
 * was built with no ratings. Anything else is a hydration mismatch.
 */
export function useReviewSummary(): ReviewSummary {
  const [summary, setSummary] = useState<ReviewSummary>({});

  useEffect(() => {
    let live = true;
    loadReviewSummary().then(s => { if (live) setSummary(s); });
    return () => { live = false; };
  }, []);

  return summary;
}
