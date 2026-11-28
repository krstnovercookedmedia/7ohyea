'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchWithTimeout } from '@/lib/fetchTimeout';
import type { ReviewAggregate } from '@/lib/reviewAggregate';
import { STORE_RATING_SOURCE, storeRatingFrom, storeRatingLabel } from '@/lib/storeRating';

/**
 * One line under the cart total: the store's average rating and review count,
 * linking to /reviews. No review text — the brief asks for the number only.
 *
 * Renders NOTHING until the figures arrive, and nothing at all on a failed
 * fetch or zero reviews. A placeholder would claim a rating exists; an
 * invented fallback would be the seeded-rating trap. It sits below the total,
 * where appearing late moves only the small print beneath it.
 */
export default function CartRating() {
  const [rating, setRating] = useState<ReviewAggregate | null>(null);

  useEffect(() => {
    let alive = true;
    fetchWithTimeout(STORE_RATING_SOURCE)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive) setRating(storeRatingFrom(d)); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!rating) return null;
  return (
    <Link
      href="/reviews"
      className="cart-rating"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 12.5, color: 'var(--ink-3)', textDecoration: 'underline', textUnderlineOffset: 2 }}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="var(--amber)" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
      <span>{storeRatingLabel(rating)}</span>
    </Link>
  );
}
