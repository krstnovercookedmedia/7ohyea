'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { PRODUCTS } from '@/lib/products';
import type { Product } from '@/lib/products';
import Stars from '@/components/Stars';
import ReviewImages from '@/components/ReviewImages';
import ReviewPager from '@/components/ReviewPager';
import { pageSlice } from '@/lib/reviewPaging';
import { useReviewsPageSeed } from '@/components/ReviewsSeed';
import type { StoreReview } from '@/lib/reviewTypes';

// Reviews used to be reachable only from the product they were left on, so a
// customer had to already be on the right page to find any. This gathers every
// approved review in one place, with the store's replies attached — the replies
// being most of the reason a page like this is worth reading, since how a seller
// answers is more informative than the rating itself.

// One definition, shared with /api/reviews and the server seed (reviewTypes.ts).
type Row = StoreReview;

export default function ReviewsPage() {
  // 🔴 Seeded from the server (2026-12-21) so the first HTML is the reviews,
  // not "Loading…". Null when the server read failed — the page then loads
  // exactly as it always has. See ReviewsSeed.tsx.
  const seed = useReviewsPageSeed();
  const [rows, setRows] = useState<Row[] | null>(seed.rows);
  // Same shape and same zero-fallback rule as the product page: a failed read
  // must promise nothing rather than a wrong number.
  const [loyalty, setLoyalty] = useState({ on: false, reviewPoints: 0, redeemRate: 0.5 });
  const [catalog, setCatalog] = useState<Product[]>(seed.catalog?.length ? seed.catalog : PRODUCTS);
  // This page collects EVERY approved review across every product, so it is the
  // one that grows without bound — nothing here is scoped to a product the way
  // the product page is. Same five-a-page treatment.
  const [page, setPage] = useState(1);
  // 0 = every rating. Filter and sort are separate axes and compose.
  const [stars, setStars] = useState(0);
  const [sort, setSort] = useState<'newest' | 'oldest' | 'highest' | 'lowest'>('newest');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/reviews?all=true')
      .then(r => r.json())
      .then(d => setRows(Array.isArray(d.reviews) ? d.reviews : []))
      .catch(() => setRows([]));
  }, []);

  useEffect(() => {
    fetch('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setCatalog(d.products); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch('/api/loyalty', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(r => r.json())
      .then(d => setLoyalty({
        on: !!d?.enabled,
        reviewPoints: d?.reviewPoints || 0,
        redeemRate: d?.redeemRate || 0.5,
      }))
      .catch(() => {});
  }, []);

  // One definition, used by both the empty state and the populated one — the
  // reward doesn't change with whether anyone has reviewed yet.
  const rewardNote = loyalty.on && loyalty.reviewPoints > 0 ? (
    <p style={{
      fontSize: 13.5, lineHeight: 1.6, color: 'var(--ink-2)', maxWidth: 620,
      padding: '11px 15px', background: 'var(--sage-tint)',
      border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', marginBottom: 30,
    }}>
      <strong style={{ color: 'var(--forest)' }}>
        Every approved review earns {loyalty.reviewPoints} loyalty point{loyalty.reviewPoints === 1 ? '' : 's'}
        {loyalty.redeemRate > 0 && ` ($${(loyalty.reviewPoints * loyalty.redeemRate).toFixed(2)} off)`}
      </strong>{' '}
      on the account matching your email. Leave one from any{' '}
      <Link href="/shop" style={{ color: 'var(--forest)', fontWeight: 600 }}>product page</Link>.
    </p>
  ) : null;

  // Resolved against the LIVE catalogue, falling back to the built-in one.
  // Reading PRODUCTS alone, a review left on a product added through /admin
  // matched nothing, so that row silently lost its product name and link.
  const name = (id: string) => catalog.find(p => p.id === id)?.name ?? null;

  // The headline average and count stay OVERALL, deliberately. Recomputing them
  // from the filtered list would make the store's rating appear to change when a
  // reader taps "1 star" — a trust signal that moves with a filter is worse than
  // no filter at all. The filtered number is shown beside the controls instead.
  const count = rows?.length ?? 0;
  const avg = count ? Math.round((rows!.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10 : 0;

  // How many reviews sit at each star, for the chip labels. A rating nobody has
  // given gets no chip — an always-present "2 ★ (0)" is a control that does
  // nothing but produce an empty list.
  const perStar = (n: number) => (rows ?? []).filter(r => Math.round(r.rating) === n).length;

  const visible = (() => {
    const list = (rows ?? []).filter(r => stars === 0 || Math.round(r.rating) === stars);
    const time = (r: Row) => new Date(r.created_at).getTime();
    if (sort === 'oldest')  return [...list].sort((a, b) => time(a) - time(b));
    if (sort === 'highest') return [...list].sort((a, b) => b.rating - a.rating || time(b) - time(a));
    if (sort === 'lowest')  return [...list].sort((a, b) => a.rating - b.rating || time(b) - time(a));
    return [...list].sort((a, b) => time(b) - time(a));
  })();

  // Without this you can be on page 3 of a 12-review list, tap "5 star", and
  // land on page 3 of a 4-review list — an empty page with no explanation.
  useEffect(() => { setPage(1); }, [stars, sort]);

  return (
    <main style={{ maxWidth: 820, margin: '0 auto', padding: '72px 24px 96px' }}>
      <span className="eyebrow" style={{ marginBottom: 12, display: 'block' }}>Reviews</span>
      <h1 className="display" style={{ fontSize: 38, lineHeight: 1.12, marginBottom: 14 }}>
        What customers have said
      </h1>

      {rows === null && <p style={{ color: 'var(--ink-3)' }}>Loading…</p>}

      {rows !== null && count === 0 && (
        // Says so plainly rather than padding the page out. A store with no
        // reviews yet is a normal thing to be; pretending otherwise is not.
        <p style={{ fontSize: 16, lineHeight: 1.7, color: 'var(--ink-2)', maxWidth: 620 }}>
          No reviews have been published yet. Reviews appear here once a customer leaves one
          and it has been checked — we don&apos;t write them ourselves, and we don&apos;t
          remove the critical ones.{' '}
          <Link href="/shop" style={{ color: 'var(--forest)', fontWeight: 600 }}>Browse the shop →</Link>
        </p>
      )}

      {rows !== null && count === 0 && rewardNote && (
        <div style={{ marginTop: 26 }}>{rewardNote}</div>
      )}

      {rows !== null && count > 0 && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 34 }}>
            {/* Not Math.round(avg): Stars draws the true fraction, and rounding
                here would put the overstatement back — 4.5 as five full stars. */}
            <Stars value={avg} />
            <span style={{ fontSize: 15, fontWeight: 700 }}>{avg.toFixed(1)}</span>
            <span style={{ fontSize: 14, color: 'var(--ink-3)' }}>
              from {count} published review{count === 1 ? '' : 's'}
            </span>
          </div>

          {rewardNote}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', marginBottom: 20 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className={'chip' + (stars === 0 ? ' active' : '')} onClick={() => setStars(0)} aria-pressed={stars === 0}>
                All ratings
              </button>
              {[5, 4, 3, 2, 1].filter(n => perStar(n) > 0).map(n => (
                <button
                  key={n}
                  className={'chip' + (stars === n ? ' active' : '')}
                  onClick={() => setStars(n)}
                  aria-pressed={stars === n}
                  aria-label={`Show only ${n} star reviews`}
                >
                  {n} ★ ({perStar(n)})
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>
                {visible.length} shown
              </span>
              <label htmlFor="review-sort" className="sr-only">Sort reviews</label>
              <select
                id="review-sort"
                value={sort}
                onChange={e => setSort(e.target.value as typeof sort)}
                style={{
                  fontFamily: 'var(--sans)', fontSize: 14, padding: '9px 14px', borderRadius: 99,
                  border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', cursor: 'pointer',
                }}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="highest">Highest rated</option>
                <option value="lowest">Lowest rated</option>
              </select>
            </div>
          </div>

          {visible.length === 0 && (
            <p style={{ fontSize: 15, color: 'var(--ink-3)', padding: '28px 0' }}>
              No {stars}-star reviews yet.{' '}
              <button onClick={() => setStars(0)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--forest)', fontWeight: 600, cursor: 'pointer', font: 'inherit' }}>
                Show all ratings
              </button>
            </p>
          )}

          {/* scrollMarginTop clears the sticky header on a page change. */}
          <div ref={listRef} style={{ display: 'flex', flexDirection: 'column', gap: 14, scrollMarginTop: 76 }}>
            {visible.slice(...pageSlice(page, visible.length)).map(r => (
              <article key={r.id} className="card" style={{ padding: '18px 20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600, fontSize: 14.5 }}>{r.name}</span>
                    {r.verified && (
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--forest)', background: 'var(--sage-tint)', padding: '2px 7px', borderRadius: 99 }}>
                        Verified
                      </span>
                    )}
                    {name(r.product_id) && (
                      <Link href={`/product/${r.product_id}`} style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>
                        {name(r.product_id)}
                      </Link>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Stars value={r.rating} />
                    <span style={{ fontSize: 12, color: 'var(--ink-4)' }}>
                      {new Date(r.created_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                </div>

                {/* pre-wrap, matching the product page — see the note there. */}
                <p style={{ fontSize: 14.5, lineHeight: 1.6, color: 'var(--ink-2)', margin: 0, whiteSpace: 'pre-wrap' }}>{r.comment}</p>
                <ReviewImages images={r.images} />

                {r.owner_reply && (
                  <div style={{ marginTop: 12, padding: '12px 14px', background: 'var(--sage-tint)', borderRadius: 'var(--r-sm)', borderLeft: '3px solid var(--forest)' }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--forest-deep)', marginBottom: 3 }}>
                      7OHYEA replied
                    </div>
                    <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)', margin: 0 }}>{r.owner_reply}</p>
                  </div>
                )}
              </article>
            ))}

            <ReviewPager page={page} total={visible.length} onChange={setPage} scrollTo={listRef} />
          </div>
        </>
      )}
    </main>
  );
}
