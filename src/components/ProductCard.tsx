'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useCart } from '@/lib/cart';
import type { Product } from '@/lib/products';

interface ProductCardProps {
  p: Product;
  href: string;
}

function Stars({ value }: { value: number }) {
  return (
    <span style={{ display: 'inline-flex', gap: 2 }}>
      {[1, 2, 3, 4, 5].map(i => (
        <svg key={i} width="13" height="13" viewBox="0 0 24 24"
          fill={i <= Math.round(value) ? 'var(--amber)' : 'none'}
          stroke={i <= Math.round(value) ? 'var(--amber)' : 'var(--ink-4)'}
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      ))}
    </span>
  );
}

export default function ProductCard({ p, href }: ProductCardProps) {
  const addItem = useCart(s => s.addItem);
  const [added, setAdded] = useState(false);

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    addItem(p.id, 1);
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };

  return (
    <Link href={href} style={{ textDecoration: 'none', display: 'block' }}>
      <div className="card" style={{
        overflow: 'hidden',
        transition: 'box-shadow .22s, transform .22s',
        cursor: 'pointer',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}
      onMouseEnter={e => {
        (e.currentTarget as HTMLDivElement).style.boxShadow = 'var(--sh-2)';
        (e.currentTarget as HTMLDivElement).style.transform = 'translateY(-3px)';
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLDivElement).style.boxShadow = '';
        (e.currentTarget as HTMLDivElement).style.transform = '';
      }}>
        {/* Image placeholder */}
        <div className={`ph ${p.tone}`} style={{
          aspectRatio: '4 / 3',
          borderRadius: 0,
          width: '100%',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          padding: 12,
          position: 'relative',
        }}>
          <div className="ph-mark">
            <span>7OHYEA</span>
          </div>
          <span className="ph-label">{p.form.toLowerCase()}</span>
          {p.badge && (
            <span className="tag tag-clay" style={{ zIndex: 1 }}>
              {p.badge}
            </span>
          )}
        </div>

        {/* Info */}
        <div style={{ padding: '18px 18px 20px', flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <Stars value={p.rating} />
              <span style={{ fontSize: 12, color: 'var(--ink-3)', fontWeight: 500 }}>
                {p.rating}
              </span>
            </div>
            <h3 style={{
              fontSize: 15.5,
              fontWeight: 600,
              lineHeight: 1.2,
              marginBottom: 4,
              color: 'var(--ink)',
            }}>
              {p.name}
            </h3>
            <p style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.4 }}>
              {p.sub}
            </p>
          </div>

          <div style={{
            marginTop: 'auto',
            paddingTop: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 7 }}>
              <span className="display" style={{
                fontSize: 20,
                fontWeight: 700,
                color: p.compareAt ? 'var(--warn)' : 'var(--ink)',
              }}>
                ${p.price.toFixed(2)}
              </span>
              {p.compareAt && (
                <span style={{
                  fontSize: 14,
                  color: 'var(--ink-4)',
                  textDecoration: 'line-through',
                }}>
                  ${p.compareAt.toFixed(2)}
                </span>
              )}
            </div>

            <button
              className="btn btn-primary btn-sm"
              onClick={handleAdd}
              style={{ flexShrink: 0, fontSize: 13 }}
            >
              {added ? (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6L9 17l-5-5"/>
                  </svg>
                  Added
                </>
              ) : (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                  </svg>
                  Add
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Link>
  );
}
