'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { PRODUCTS, STRENGTHS } from '@/lib/products';
import ProductCard from '@/components/ProductCard';

const MAX_QTY = 20;

function Stars({ value }: { value: number }) {
  return (
    <span style={{ display: 'inline-flex', gap: 2 }}>
      {[1, 2, 3, 4, 5].map(i => (
        <svg key={i} width="14" height="14" viewBox="0 0 24 24"
          fill={i <= Math.round(value) ? 'var(--amber)' : 'none'}
          stroke={i <= Math.round(value) ? 'var(--amber)' : 'var(--ink-4)'}
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      ))}
    </span>
  );
}

export default function ProductPage() {
  const params = useParams();
  const id = params.id as string;
  const p = PRODUCTS.find(x => x.id === id) || PRODUCTS[0];

  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState('about');
  const [added, setAdded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>([]);
  const addItem = useCart(s => s.addItem);

  const related = PRODUCTS.filter(x => x.id !== p.id && (x.cat === p.cat || x.strength === p.strength)).slice(0, 3);

  useEffect(() => {
    const key = '7oh_recently_viewed';
    const stored = JSON.parse(localStorage.getItem(key) || '[]') as string[];
    const updated = [id, ...stored.filter(i => i !== id)].slice(0, 6);
    localStorage.setItem(key, JSON.stringify(updated));
    setRecentlyViewed(stored.filter(i => i !== id).slice(0, 4));
  }, [id]);

  // Reset image error when product changes
  useEffect(() => { setImgError(false); }, [id]);

  const handleAdd = () => {
    if (!inStock) return;
    addItem(p.id, qty);
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };

  const tabs = [
    { id: 'about', label: 'About' },
    { id: 'lab', label: 'Lab report' },
    { id: 'dosing', label: 'Handling' },
  ];

  const inStock = p.stock === undefined || p.stock === null || p.stock > 0;

  const structuredData = {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: p.name,
    description: p.blurb,
    image: p.img ? `https://7ohyea.com${p.img}` : undefined,
    brand: { '@type': 'Brand', name: '7OHYEA' },
    sku: p.id,
    mpn: p.batch || p.id,
    aggregateRating: p.reviews > 0 ? {
      '@type': 'AggregateRating',
      ratingValue: p.rating.toFixed(1),
      reviewCount: p.reviews,
      bestRating: 5,
      worstRating: 1,
    } : undefined,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'CAD',
      price: p.price.toFixed(2),
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `https://7ohyea.com/product/${p.id}`,
      seller: { '@type': 'Organization', name: '7OHYEA' },
      priceValidUntil: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    },
  };

  return (
    <div className="rise">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />

      <div className="wrap" style={{ padding: '26px 32px 20px' }}>
        <Link href="/shop" style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 22, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          ← Back to shop
        </Link>

        <div className="grid-2col-product" style={{ marginTop: 16 }}>
          {/* Gallery */}
          <div className="product-sticky" style={{ position: 'sticky', top: 92 }}>
            <div style={{ aspectRatio: '1/1', borderRadius: 'var(--r-xl)', overflow: 'hidden', position: 'relative' }}>
              {p.img && !imgError ? (
                <Image
                  src={p.img}
                  alt={p.name}
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  style={{ objectFit: 'cover' }}
                  onError={() => setImgError(true)}
                  priority
                />
              ) : (
                <div className={`ph ${p.tone}`} style={{ width: '100%', height: '100%' }}>
                  <div className="ph-mark"><span>7ohyea</span></div>
                  <span className="ph-label">{p.form.toLowerCase()}</span>
                </div>
              )}
            </div>
            <div className="grid-product-thumbs">
              {['front', 'back · label', 'texture', 'COA scan'].map((l, i) => (
                <div key={i} style={{
                  aspectRatio: '1/1',
                  borderRadius: 'var(--r)',
                  overflow: 'hidden',
                  position: 'relative',
                  opacity: i ? .7 : 1,
                  border: i === 0 ? '2px solid var(--forest)' : '1px solid var(--line)',
                }}>
                  {i === 0 && p.img && !imgError ? (
                    <Image
                      src={p.img}
                      alt={p.name}
                      fill
                      sizes="80px"
                      style={{ objectFit: 'cover' }}
                    />
                  ) : (
                    <div className={`ph ${p.tone}`} style={{ width: '100%', height: '100%' }}>
                      <span className="ph-label" style={{ fontSize: 9 }}>{l}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Info */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 7,
                padding: '6px 12px',
                borderRadius: 'var(--r-sm)',
                background: 'var(--sage-tint)',
                color: 'var(--forest-deep)',
                fontSize: 11,
                fontFamily: 'var(--mono)',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v18m0 0h10a2 2 0 002-2V9M9 21H5a2 2 0 01-2-2V9m0 0h18"/>
                </svg>
                Batch #{p.batch} · COA
              </span>
              {p.badge && <span className="tag tag-clay">{p.badge}</span>}
            </div>

            <h1 className="display" style={{ fontSize: 38, marginBottom: 8 }}>{p.name}</h1>
            <p style={{ fontSize: 16, color: 'var(--ink-3)', marginBottom: 16 }}>{p.sub}</p>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 22 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Stars value={p.rating} />
                <span style={{ fontSize: 13.5, color: 'var(--ink-2)' }}>{p.rating}</span>
              </span>
              <span style={{ color: 'var(--line)' }}>|</span>
              {STRENGTHS[p.strength] && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <span className={'dot ' + STRENGTHS[p.strength].dot} style={{ width: 8, height: 8, borderRadius: '50%', display: 'inline-block' }} />
                  {STRENGTHS[p.strength].label}
                  <span style={{ color: 'var(--ink-4)' }}>· {STRENGTHS[p.strength].note}</span>
                </span>
              )}
            </div>

            <p style={{ fontSize: 16, lineHeight: 1.65, color: 'var(--ink-2)', marginBottom: 24 }}>{p.blurb}</p>

            {/* Spec strip */}
            <div className="grid-spec-strip">
              {[['7OH / tablet', p.mg], ['Purity', p.purity], ['Count', p.count]].map(([k, val], i) => (
                <div key={k} style={{ padding: '14px 16px', borderLeft: i ? '1px solid var(--line)' : 'none', background: 'var(--card)' }}>
                  <div className="mono" style={{ fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-4)', marginBottom: 4 }}>{k}</div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{val}</div>
                </div>
              ))}
            </div>

            {/* Purchase */}
            <div className="card" style={{ padding: 22, marginBottom: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <span style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                  <span className="display" style={{ fontSize: 30, fontWeight: 700, color: p.compareAt ? 'var(--warn)' : 'inherit' }}>
                    ${p.price.toFixed(2)}
                  </span>
                  {p.compareAt && (
                    <>
                      <span style={{ fontSize: 18, color: 'var(--ink-3)', textDecoration: 'line-through' }}>${p.compareAt.toFixed(2)}</span>
                      <span className="tag tag-lab" style={{ fontSize: 11 }}>Save ${(p.compareAt - p.price).toFixed(2)}</span>
                    </>
                  )}
                </span>
                <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{p.serving}</span>
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', border: '1px solid var(--line)', borderRadius: 99, overflow: 'hidden' }}>
                    <button onClick={() => setQty(q => Math.max(1, q - 1))} style={{ padding: '12px 16px', fontSize: 18, color: 'var(--ink-2)' }}>−</button>
                    <span className="tnum" style={{ width: 28, textAlign: 'center', fontWeight: 600 }}>{qty}</span>
                    <button
                      onClick={() => setQty(q => Math.min(MAX_QTY, q + 1))}
                      style={{ padding: '12px 16px', fontSize: 18, color: qty >= MAX_QTY ? 'var(--ink-4)' : 'var(--ink-2)' }}
                      disabled={qty >= MAX_QTY}
                    >+</button>
                  </div>
                  {qty >= MAX_QTY && (
                    <p style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 4, textAlign: 'center' }}>Max {MAX_QTY} per order</p>
                  )}
                </div>
                <button
                  className="btn btn-primary btn-block"
                  style={{ flex: 1, opacity: inStock ? 1 : 0.6 }}
                  onClick={handleAdd}
                  disabled={!inStock}
                >
                  {!inStock ? 'Out of stock' : added ? 'Added to cart ✓' : `Add ${qty} to cart · $${(p.price * qty).toFixed(2)}`}
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, fontSize: 12.5, color: 'var(--ink-3)' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                </svg>
                Discreet packaging · ships in 1 business day · age verified at delivery
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12.5, color: 'var(--ink-3)' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="1" y="3" width="15" height="13"/><path d="M16 8h4l3 5v3h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
                </svg>
                Flat $12 shipping to any Canadian address
              </div>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--line)', marginBottom: 18 }}>
              {tabs.map(t => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  style={{
                    padding: '10px 16px', fontSize: 14.5, fontWeight: 600,
                    color: tab === t.id ? 'var(--forest)' : 'var(--ink-3)',
                    borderBottom: tab === t.id ? '2px solid var(--forest)' : '2px solid transparent',
                    marginBottom: -1, background: 'none',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div style={{ minHeight: 150 }}>
              {tab === 'about' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 15, lineHeight: 1.6, color: 'var(--ink-2)' }}>
                  <p><strong style={{ color: 'var(--ink)' }}>Intended use:</strong> {p.use}.</p>
                  <p>Produced and lab-tested in British Columbia, Canada in small, traceable batches. We rotate batches often, so the certificate you see always matches the material you receive.</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    {['Research-grade', 'Lab-tested', 'No fillers', 'Made in Canada'].map(t => (
                      <span key={t} className="chip static">{t}</span>
                    ))}
                  </div>
                </div>
              )}
              {tab === 'lab' && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>Certificate of Analysis · Batch #{p.batch}</span>
                    <button className="btn btn-ghost btn-sm">Download PDF</button>
                  </div>
                  {[
                    ['7-hydroxymitragynine', p.mg + ' / tablet', 'ok'],
                    ['Purity', p.purity, 'ok'],
                    ['Heavy metals', 'Below limit', 'ok'],
                    ['Salmonella / E. coli', 'Not detected', 'ok'],
                    ['Tablet weight uniformity', 'Pass', 'ok'],
                  ].map(([k, val]) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--line-2)', fontSize: 14 }}>
                      <span style={{ color: 'var(--ink-2)' }}>{k}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                        {val}
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--forest)', display: 'inline-block' }} />
                      </span>
                    </div>
                  ))}
                  <p style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 12 }}>Tested by an ISO-17025 accredited independent lab. Full chromatography report in the PDF.</p>
                </div>
              )}
              {tab === 'dosing' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--ink-2)' }}>
                    This material is supplied strictly for laboratory and analytical research — <strong>{p.serving}</strong>. Handle only in a controlled environment by trained personnel.
                  </p>
                  {[
                    { t: 'Use protective equipment', d: 'Gloves, eye protection, and proper ventilation when handling reference material.' },
                    { t: 'Store securely', d: 'Cool, dark, sealed, and away from children and untrained persons.' },
                    { t: 'Follow your protocol', d: 'Quantities and methods depend on your study design and institutional safety guidelines.' },
                  ].map((d, i) => (
                    <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'baseline' }}>
                      <span className="mono" style={{ width: 60, fontWeight: 700, color: 'var(--forest-deep)', fontSize: 13.5 }}>{String(i + 1).padStart(2, '0')}</span>
                      <div>
                        <span style={{ fontWeight: 600, fontSize: 14 }}>{d.t}</span>
                        <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>{d.d}</div>
                      </div>
                    </div>
                  ))}
                  <div style={{ padding: 14, background: 'var(--warn-bg)', borderRadius: 'var(--r-sm)', fontSize: 13, color: 'var(--warn)', lineHeight: 1.5, marginTop: 6 }}>
                    Not for human or animal consumption. For research and analytical use only. Confirm the legal status of these materials in your jurisdiction before ordering.
                  </div>
                  <Link href="/learn" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start', marginTop: 4 }}>
                    Learn more →
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Related products */}
        {related.length > 0 && (
          <div style={{ marginTop: 70 }}>
            <h2 className="display" style={{ fontSize: 26, marginBottom: 22 }}>Pairs well with</h2>
            <div className="grid-3col-related">
              {related.map(r => (
                <ProductCard key={r.id} p={r} href={`/product/${r.id}`} />
              ))}
            </div>
          </div>
        )}

        {/* Recently viewed */}
        {recentlyViewed.length > 0 && (() => {
          const rvProducts = recentlyViewed.map(rid => PRODUCTS.find(x => x.id === rid)).filter(Boolean);
          if (!rvProducts.length) return null;
          return (
            <div style={{ marginTop: 60 }}>
              <h2 className="display" style={{ fontSize: 26, marginBottom: 22 }}>Recently viewed</h2>
              <div className="grid-4col">
                {rvProducts.map(r => r && (
                  <ProductCard key={r.id} p={r} href={`/product/${r.id}`} />
                ))}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
