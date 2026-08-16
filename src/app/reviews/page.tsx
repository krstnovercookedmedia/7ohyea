'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PRODUCTS } from '@/lib/products';
import type { Product } from '@/lib/products';
import Stars from '@/components/Stars';

// Reviews used to be reachable only from the product they were left on, so a
// customer had to already be on the right page to find any. This gathers every
// approved review in one place, with the store's replies attached — the replies
// being most of the reason a page like this is worth reading, since how a seller
// answers is more informative than the rating itself.

interface Row {
  id: string; product_id: string; name: string; role?: string | null;
  rating: number; comment: string; created_at: string;
  verified?: boolean | null; owner_reply?: string | null; owner_reply_at?: string | null;
  images?: string[] | null;
}

export default function ReviewsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  // Same shape and same zero-fallback rule as the product page: a failed read
  // must promise nothing rather than a wrong number.
  const [loyalty, setLoyalty] = useState({ on: false, reviewPoints: 0, redeemRate: 0.5 });
  const [catalog, setCatalog] = useState<Product[]>(PRODUCTS);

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

  // Computed from the rows actually shown, so the number on screen and the
  // reviews under it can never disagree.
  const count = rows?.length ?? 0;
  const avg = count ? Math.round((rows!.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10 : 0;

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

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {rows.map(r => (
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
                {Array.isArray(r.images) && r.images.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                    {r.images.map((src: string) => (
                      // Opens the full image in a new tab rather than a lightbox: one tap on a
                      // phone, no focus trap to get wrong, and it works with the image saved.
                      <a key={src} href={src} target="_blank" rel="noreferrer noopener"
                        style={{ display: 'block', lineHeight: 0 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt="Photo from this review" loading="lazy" width={92} height={92}
                          style={{ width: 92, height: 92, objectFit: 'cover', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)' }} />
                      </a>
                    ))}
                  </div>
                )}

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
          </div>
        </>
      )}
    </main>
  );
}
