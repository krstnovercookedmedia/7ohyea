'use client';

import Link from 'next/link';
import Image from 'next/image';
import FavoriteButton from './FavoriteButton';
import Stars from './Stars';
import { useReviewSummary } from '@/lib/reviewSummary';
import { canRenderImage } from '@/lib/upload';
import { salePercentFor, unitPrice, unitCompareAt, productAvailable } from '@/lib/products';
import type { Product } from '@/lib/products';

interface ProductCardProps {
  p: Product;
  href: string;
  /** h3 by default (cards sit under a section h2). Pass h2 where the grid follows the page h1 directly. */
  headingLevel?: 'h2' | 'h3';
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
  // Both shot 2026-08-12. Spearmint is tan rather than green — that's the
  // actual tablet, not a mistake in the mapping.
  'wild-berry-50':      { bg: '#251a1a', fg: '#b08d80' },
  'spearmint-80':       { bg: '#241d12', fg: '#c9a878' },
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

export default function ProductCard({ p, href, headingLevel = 'h3' }: ProductCardProps) {
  const Heading = headingLevel;
  // White tile to match the product photos themselves (shot on white).
  const fg = (PRODUCT_COLORS[p.id] ?? { fg: 'var(--platinum)' }).fg;
  const colors = { bg: '#ffffff', fg };
  const inStock = productAvailable(p);

  // A percentage sale prices the whole product down — the single-unit figure
  // here and every pack tier on the product page — so the card has to read it
  // rather than `p.price`, or the tile advertises a price the buy screen does
  // not honour.
  const salePct = salePercentFor(p);
  const price = unitPrice(p);
  const was = unitCompareAt(p);
  // A manual badge still wins: it is the one somebody chose. Otherwise a sale
  // announces itself, because a strikethrough alone is easy to scroll past on a
  // grid and the whole point of a sale is being noticed.
  const badge = p.badge || (salePct > 0 ? `${salePct}% off` : '');

  // No cart state here any more — see the note on the View details button. The
  // card holds no component state at all now, which also removes the last thing
  // that could hydrate differently from the statically prerendered HTML.

  // Real approved reviews only — NEVER p.rating / p.reviews, which are seeded
  // marketing numbers (4.8 from 47 reviews). Showing those beside a genuine
  // rating on the next card over would make both untrustworthy, and publishing
  // them as review data is the snippet-spam rule in reviewsServer.ts.
  const rating = useReviewSummary()[p.id];

  // The card is no longer one big <a>. A <button> nested inside an anchor is
  // invalid HTML and breaks keyboard and screen-reader navigation, so the image
  // and title are their own links and the button is a sibling.
  return (
      <div className="card product-card-hover" style={{
        overflow: 'hidden',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        // Containing block for the save button, which floats over the image.
        position: 'relative',
      }}>
        {/* Sits outside the image Link on purpose: nesting a button inside an
            anchor is invalid HTML, and browsers recover from it inconsistently
            — a tap can fire both the save and the navigation. */}
        <FavoriteButton id={p.id} name={p.name} />
        {/* Product image — its own link, since the card as a whole no longer is.
            aria-hidden + tabIndex -1: the title link right below points to the
            same place, and two adjacent links to one product make a screen reader
            announce every product twice. */}
        <Link href={href} aria-hidden tabIndex={-1} style={{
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
          {/* 🔴 `canRenderImage`, not a truthiness check on `p.img`. The admin
              image field accepts a PASTED value, and `next/image` refuses a
              host missing from `remotePatterns` with a 400 — so a foreign URL
              renders a broken-image icon here rather than falling through to
              the placeholder tile below, which is the honest state for a
              product whose picture we cannot serve. Same fault the blog's
              ingested covers had; one predicate, in `upload.ts`. */}
          {p.img && canRenderImage(p.img) ? (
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
          {badge && inStock && (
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
              {badge}
            </span>
          )}
        </Link>

        {/* Info — name, price, rating, then the single View details button */}
        <div style={{ padding: '18px 18px 20px', flex: 1, display: 'flex', flexDirection: 'column' }}>
          <Heading style={{
            fontSize: 15.5,
            fontWeight: 700,
            lineHeight: 1.25,
            marginBottom: 6,
            fontFamily: 'var(--display)',
          }}>
            <Link href={href} style={{ color: 'var(--ink)', textDecoration: 'none' }}>
              {p.name}
            </Link>
          </Heading>
          {/* 🔴 `p.sub` — "Lowest strength", "Mid strength" — is GONE from the
              card (owner's instruction, 2026-09-06). It restated the product
              name: "15 mg 7OH Tablet - Berry Cherry" already says 15 mg, so a
              second line saying "Lowest strength" spent a row of every tile
              telling the reader something they had just read, and pushed the
              price further down on the screen where ~99% of traffic is.

              Removed from the COMPONENT, so it goes from all five surfaces that
              render a card — /shop, the home page, /cities/[city] and the
              related and recently-viewed rails. Keeping it on some and not
              others would be the odd outcome, and the reason it is noise is the
              same everywhere.

              `sub` itself is untouched: it is still the subtitle on the product
              page, still editable in /admin, and still what the admin list
              shows under each name. This is a card decision, not a data one. */}

          {/* Rating. The row is height-reserved whether or not there is one:
              ratings arrive after mount (the grid is statically prerendered), so
              without reserved space every card with reviews would jump down the
              moment they land — and only some cards, which reads as a glitch.
              Products with no approved reviews show nothing rather than "no
              reviews yet"; on a grid of thirteen that line is noise, and its
              absence already says the same thing. */}
          {/* A fixed height, not a minimum: at `minHeight: 16` the 11.5px label's
              own line box came to 17px, so a rated card grew by a pixel — and in
              a CSS grid that re-sizes the whole row, which measured as four cards
              moving. `lineHeight: 1` keeps the label inside the box. */}
          <div style={{ height: 18, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
            {rating && (
              <>
                <Stars value={rating.average} size={12} />
                <span style={{ fontSize: 11.5, lineHeight: 1, color: 'var(--ink-3)' }}>
                  {rating.average.toFixed(1)}
                  <span style={{ color: 'var(--ink-4)' }}> ({rating.count})</span>
                </span>
              </>
            )}
          </div>

          <div style={{ marginTop: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 12 }}>
              {was !== undefined && (
                <span style={{
                  fontSize: 14.5,
                  color: 'var(--ink-4)',
                  textDecoration: 'line-through',
                }}>
                  C${was.toFixed(2)}
                </span>
              )}
              <span className="display" style={{
                fontSize: 20,
                fontWeight: 700,
                color: was !== undefined ? 'var(--forest)' : 'var(--ink)',
              }}>
                C${price.toFixed(2)}
              </span>
            </div>

            {/* 🔴 The card does NOT add to the cart, and that is deliberate
                (owner's instruction, 2026-09-06). Every product is sold by a pack
                size chosen on its own page, so a card can only ever add a
                quantity the customer never picked — and the price beside the
                button is the single-unit price, so what it added and what it
                charged would not match what was on screen.

                It reads worse still on a powder: those are sold by weight, and
                the smallest tier is 0.5 g, so "Add to cart" from a grid meant
                committing to a half gram from a button showing a per-0.1 g
                price. `smallestPackFor()` made that arithmetic correct without
                making it comprehensible.

                So the whole card is now browse-only: image, title and this
                button all go to the same place. Don't reinstate an add button
                here without a pack picker beside it. */}
            <Link
              href={href}
              className={`btn btn-block ${inStock ? 'btn-primary' : 'btn-dark'}`}
              style={{ fontSize: 14, textDecoration: 'none' }}
              /* Names the product: "View details" repeated down a grid of
                 twenty-five tells a screen-reader user nothing about which one. */
              aria-label={inStock ? `View details for ${p.name}` : `${p.name} is out of stock — view details`}
            >
              {inStock ? 'View details' : 'Out of stock'}
            </Link>

            {/* Out of stock still LINKS rather than rendering a dead button. It
                used to be disabled with no way through to the page at all, so a
                product that was temporarily out could not be read about, shared
                or restock-requested — and a retired product's page is also where
                a ranking URL lands. The label still says "Out of stock" so
                nothing is oversold. */}
          </div>
        </div>
      </div>
  );
}
