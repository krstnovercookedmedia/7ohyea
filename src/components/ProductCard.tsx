'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { useCart } from '@/lib/cart';
import { funnel } from '@/lib/track';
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
          fill={i <= Math.round(value) ? 'var(--amber-vivid)' : 'none'}
          stroke={i <= Math.round(value) ? 'var(--amber-vivid)' : 'var(--ink-4)'}
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      ))}
    </span>
  );
}

// Real product colors matched to actual tablet/powder photos
export const PRODUCT_COLORS: Record<string, { bg: string; fg: string }> = {
  'berry-cherry-15':    { bg: '#2a1e2e', fg: '#c9a8d8' },
  'grape-15':           { bg: '#1e1e2a', fg: '#9e94c0' },
  'blue-razz-30':       { bg: '#0f2228', fg: '#6eb5c0' },
  'strawberry-lime-30': { bg: '#2a1520', fg: '#e8918a' },
  'lime-30':            { bg: '#142214', fg: '#7ac48a' },
  'orange-50':          { bg: '#231a0a', fg: '#d4a855' },
  'fruit-punch-50':     { bg: '#2a1518', fg: '#e88888' },
  'lemon-mit-100':      { bg: '#1e1e0a', fg: '#d4c85e' },
  'mit-fullspectrum-43':{ bg: '#1e1608', fg: '#c4a87e' },
  'mit-95':             { bg: '#161616', fg: '#b8b4a8' },
  'powder-7oh-77':      { bg: '#1e1008', fg: '#c47840' },
  'powder-7oh-83':      { bg: '#1e1600', fg: '#d4a830' },
  'powder-7oh-93':      { bg: '#1a1800', fg: '#e0d4a0' },
};

export default function ProductCard({ p, href }: ProductCardProps) {
  const addItem = useCart(s => s.addItem);
  const [added, setAdded] = useState(false);
  const colors = PRODUCT_COLORS[p.id] ?? { bg: '#181b22', fg: 'var(--forest)' };
  const isPowder = p.form === 'Loose powder';

  const inStock = p.stock === undefined || p.stock === null || p.stock > 0;

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!inStock) return;
    addItem(p.id, 1);
    funnel.addToCart(p.id, p.name, p.price, 1);
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };

  return (
    <Link href={href} style={{ textDecoration: 'none', display: 'block' }}>
      <div className="card product-card-hover" style={{
        overflow: 'hidden',
        cursor: 'pointer',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}>
        {/* Product image */}
        <div style={{
          aspectRatio: '4 / 3',
          width: '100%',
          background: colors.bg,
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          {p.img ? (
            <>
              <Image
                src={p.img}
                alt={p.name}
                fill
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                className="product-float"
                style={{ objectFit: 'contain', padding: '16px', animationDelay: `-${(p.id.length % 6) * 0.7}s` }}
              />
              <span className="product-shine" />
            </>
          ) : (
            <div className="product-float" style={{
              width: 72, height: 72,
              borderRadius: '50%',
              background: `radial-gradient(ellipse at 35% 30%, ${colors.fg}ee, ${colors.fg}55)`,
              animationDelay: `-${(p.id.length % 6) * 0.7}s`,
            }} />
          )}
          {!inStock && (
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3 }}>
              <span style={{ background: 'rgba(0,0,0,.7)', color: '#fff', fontWeight: 700, fontSize: 12, fontFamily: 'var(--mono)', letterSpacing: '0.08em', textTransform: 'uppercase', padding: '6px 12px', borderRadius: 4 }}>Out of stock</span>
            </div>
          )}
          {p.badge && inStock && (
            <span style={{
              position: 'absolute', top: 10, left: 10,
              background: 'var(--amber-vivid)',
              color: '#fff',
              fontSize: 11,
              fontWeight: 700,
              fontFamily: 'var(--mono)',
              letterSpacing: '0.06em',
              padding: '3px 8px',
              borderRadius: 4,
              textTransform: 'uppercase',
              zIndex: 2,
            }}>
              {p.badge}
            </span>
          )}
        </div>

        {/* Info */}
        <div style={{ padding: '18px 18px 20px', flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ marginBottom: 8 }}>
            {p.reviews > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Stars value={p.rating} />
                <span style={{ fontSize: 12, color: 'var(--ink-3)', fontWeight: 500 }}>
                  {p.rating} ({p.reviews})
                </span>
              </div>
            )}
            <h3 style={{
              fontSize: 15.5,
              fontWeight: 600,
              lineHeight: 1.2,
              marginBottom: 4,
              color: 'var(--ink)',
              fontFamily: 'var(--display)',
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
                color: p.compareAt ? 'var(--forest)' : 'var(--ink)',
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
              disabled={!inStock}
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
                  {inStock ? 'Add' : 'Out of stock'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Link>
  );
}
