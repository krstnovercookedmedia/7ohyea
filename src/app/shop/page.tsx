'use client';

import { useState, useEffect } from 'react';
import ProductCard from '@/components/ProductCard';
import ErrorBoundary from '@/components/ErrorBoundary';
import { SkeletonProductCard } from '@/components/Skeleton';
import { PRODUCTS, CATEGORIES } from '@/lib/products';
import type { Product } from '@/lib/products';

const STRENGTH_FILTERS = [
  { id: 'all', label: 'All strengths', dot: null },
  { id: 's15', label: '15 mg', dot: 'vein-green' },
  { id: 's30', label: '30 mg', dot: 'vein-gold' },
  { id: 's50', label: '50 mg', dot: 'vein-red' },
  { id: 'pure', label: 'Powder', dot: 'vein-gold' },
];

export default function ShopPage() {
  const [cat, setCat] = useState('all');
  const [strength, setStrength] = useState('all');
  const [sort, setSort] = useState('featured');
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState<Product[]>(PRODUCTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setProducts(d.products); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  const q = search.toLowerCase();
  let list = products.filter(p =>
    (cat === 'all' || p.cat === cat) &&
    (strength === 'all' || p.strength === strength) &&
    (!q || p.name.toLowerCase().includes(q) || p.blurb.toLowerCase().includes(q) || p.mg.toLowerCase().includes(q))
  );
  if (sort === 'low') list = [...list].sort((a, b) => a.price - b.price);
  if (sort === 'high') list = [...list].sort((a, b) => b.price - a.price);
  if (sort === 'rated') list = [...list].sort((a, b) => b.rating - a.rating);

  return (
    <div className="rise">
      {/* Header band */}
      <section style={{ background: 'var(--card)', borderBottom: '1px solid var(--line)' }}>
        <div className="wrap" style={{ padding: '44px 32px 40px' }}>
          <span className="eyebrow" style={{ marginBottom: 14 }}>The shop</span>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
            <h1 className="display" style={{ fontSize: 40, maxWidth: 520 }}>
              Lab-tested, research-grade 7OH — calibrated for your studies.
            </h1>
            <p style={{ fontSize: 14.5, color: 'var(--ink-3)', maxWidth: 280, lineHeight: 1.55 }}>
              Every item links to its certificate of analysis. Filter by strength or format to match your protocol.
            </p>
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: '30px 32px 40px' }}>
        {/* Search */}
        <div style={{ position: 'relative', marginBottom: 18 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
            <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
          </svg>
          <input
            type="search"
            placeholder="Search products…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              width: '100%', padding: '11px 14px 11px 40px', fontFamily: 'var(--sans)',
              fontSize: 14.5, border: '1px solid var(--line)', borderRadius: 'var(--r-pill)',
              background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
            }}
            onFocus={e => (e.target.style.borderColor = 'var(--forest)')}
            onBlur={e => (e.target.style.borderColor = 'var(--line)')}
          />
        </div>

        {/* Category filters */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
          {CATEGORIES.map(c => (
            <button
              key={c.id}
              className={'chip' + (cat === c.id ? ' active' : '')}
              onClick={() => setCat(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Strength + sort row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 26 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {STRENGTH_FILTERS.map(v => (
              <button
                key={v.id}
                className={'chip' + (strength === v.id ? ' active' : '')}
                onClick={() => setStrength(v.id)}
              >
                {v.dot && <span className={'dot ' + v.dot} style={{ width: 8, height: 8, borderRadius: '50%', display: 'inline-block' }} />}
                {v.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{list.length} products</span>
            <select
              value={sort}
              onChange={e => setSort(e.target.value)}
              style={{
                fontFamily: 'var(--sans)', fontSize: 14, padding: '9px 14px', borderRadius: 99,
                border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', cursor: 'pointer',
              }}
            >
              <option value="featured">Featured</option>
              <option value="low">Price: low → high</option>
              <option value="high">Price: high → low</option>
              <option value="rated">Top rated</option>
            </select>
          </div>
        </div>

        {/* Grid */}
        <ErrorBoundary>
          {loading ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 22 }}>
              {Array.from({ length: 6 }).map((_, i) => <SkeletonProductCard key={i} />)}
            </div>
          ) : error ? (
            <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--ink-3)' }}>
              <p style={{ marginBottom: 14 }}>Could not load products. Showing defaults.</p>
            </div>
          ) : list.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 22, gridAutoFlow: 'dense' }}>
              {list.map((p: Product, i: number) => (
                <div key={p.id} className={i === 0 ? 'product-card-featured' : undefined}>
                  <ProductCard p={p} href={`/product/${p.id}`} />
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--ink-3)' }}>
              No products match those filters.
              <div style={{ marginTop: 14 }}>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => { setCat('all'); setStrength('all'); setSearch(''); }}
                >
                  Clear filters
                </button>
              </div>
            </div>
          )}
        </ErrorBoundary>
      </section>
    </div>
  );
}
