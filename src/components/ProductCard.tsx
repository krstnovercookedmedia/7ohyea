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
  'blue-razz-30':       { bg: '#0f2228', fg: '#6eb5c0' },
  'strawberry-lime-30': { bg: '#2a1520', fg: '#e8918a' },
  'lime-30':            { bg: '#142214', fg: '#7ac48a' },
  'orange-50':          { bg: '#231a0a', fg: '#d4a855' },
  'fruit-punch-50':     { bg: '#2a1518', fg: '#e88888' },
  'lemon-mit-100':      { bg: '#1e1e0a', fg: '#d4c85e' },
};

// Photos are stored cropped to their own edges (no white letterbox), so `cover`
// fills the tile edge to edge and the browser works out the right zoom per
// photo. Don't reintroduce padding here — and if photos are ever re-exported,
// trim the white border out of the FILE rather than compensating in CSS: while
// they were padded onto a square canvas, a square image in a square tile fit
// exactly, which made `cover` and `contain` render identically and left the
// white margin visible no matter which was set.
const FILL_TILE: React.CSSProperties = { objectFit: 'cover' };

// Square tiles keep the shop grid uniform regardless of each photo's crop.
const TILE_ASPECT = '1 / 1';

export default function ProductCard({ p, href }: ProductCardProps) {
  // White tile to match the product photos themselves (shot on white).
  const fg = (PRODUCT_COLORS[p.id] ?? { fg: 'var(--platinum)' }).fg;
  const colors = { bg: '#ffffff', fg };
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
          aspectRatio: TILE_ASPECT,
          width: '100%',
          background: colors.bg,
          borderBottom: '1px solid var(--line)',
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          {p.img ? (
            <Image
              src={p.img}
              alt={p.name}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              style={FILL_TILE}
            />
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
