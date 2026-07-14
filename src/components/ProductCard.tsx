'use client';

import Link from 'next/link';
import Image from 'next/image';
import type { Product } from '@/lib/products';

interface ProductCardProps {
  p: Product;
  href: string;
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
  // Uniform premium dark tile for every product (no green/colored backdrops) —
  // gives the pale tablets consistent contrast on the white product section.
  const fg = (PRODUCT_COLORS[p.id] ?? { fg: 'var(--platinum)' }).fg;
  const colors = { bg: 'linear-gradient(160deg, #17171b 0%, #0f0f12 100%)', fg };
  const inStock = p.stock === undefined || p.stock === null || p.stock > 0;

  return (
    <Link href={href} style={{ textDecoration: 'none', display: 'block', height: '100%' }}>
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
              background: 'var(--forest)',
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

        {/* Info — matches liked layout: name, sale price, red "View Details" */}
        <div style={{ padding: '18px 18px 20px', flex: 1, display: 'flex', flexDirection: 'column' }}>
          <h3 style={{
            fontSize: 15.5,
            fontWeight: 700,
            lineHeight: 1.25,
            marginBottom: 6,
            color: 'var(--ink)',
            fontFamily: 'var(--display)',
          }}>
            {p.name}
          </h3>
          <p style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.4, marginBottom: 12 }}>
            {p.sub}
          </p>

          <div style={{ marginTop: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 12 }}>
              {p.compareAt && (
                <span style={{
                  fontSize: 14.5,
                  color: 'var(--ink-4)',
                  textDecoration: 'line-through',
                }}>
                  C${p.compareAt.toFixed(2)}
                </span>
              )}
              <span className="display" style={{
                fontSize: 20,
                fontWeight: 700,
                color: p.compareAt ? 'var(--forest)' : 'var(--ink)',
              }}>
                C${p.price.toFixed(2)}
              </span>
            </div>

            <span
              className="btn btn-primary btn-block"
              style={{ fontSize: 14, pointerEvents: 'none' }}
            >
              {inStock ? 'View Details' : 'Out of stock'}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
