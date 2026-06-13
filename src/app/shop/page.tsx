'use client';

import { useState, useEffect } from 'react';
import ProductCard from '@/components/ProductCard';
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
  const [products, setProducts] = useState<Product[]>(PRODUCTS);

  useEffect(() => {
    fetch('/api/products')
      .then(r => r.json())
      .then(d => { if (d.products?.length) setProducts(d.products); })
      .catch(() => {});
  }, []);

  let list = products.filter(p =>
    (cat === 'all' || p.cat === cat) &&
    (strength === 'all' || p.strength === strength)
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
        {list.length ? (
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
                onClick={() => { setCat('all'); setStrength('all'); }}
              >
                Clear filters
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
