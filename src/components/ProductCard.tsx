'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useCart } from '@/lib/cart';
import { funnel } from '@/lib/track';
import FavoriteButton from './FavoriteButton';
import Stars from './Stars';
import { useReviewSummary } from '@/lib/reviewSummary';
import type { Product } from '@/lib/products';
import { smallestPackFor } from '@/lib/products';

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

export default function ProductCard({ p, href }: ProductCardProps) {
  // White tile to match the product photos themselves (shot on white).
  const fg = (PRODUCT_COLORS[p.id] ?? { fg: 'var(--platinum)' }).fg;
  const colors = { bg: '#ffffff', fg };
  const inStock = p.stock === undefined || p.stock === null || p.stock > 0;

  const addItem = useCart(s => s.addItem);
  const [added, setAdded] = useState(false);
  const [buying, setBuying] = useState(false);
  const router = useRouter();

  // Real approved reviews only — NEVER p.rating / p.reviews, which are seeded
  // marketing numbers (4.8 from 47 reviews). Showing those beside a genuine
  // rating on the next card over would make both untrustworthy, and publishing
  // them as review data is the snippet-spam rule in reviewsServer.ts.
  const rating = useReviewSummary()[p.id];

  // Adds a single unit. Pack tiers (10/30/60) stay on the product page, where
  // the price per tier is actually visible — silently adding a 30-pack from a
  // card showing the single-unit price would be a bait and switch.
  // funnel.addToCart mirrors what the product page fires. Without it, adds from
  // the shop grid were invisible to Reports while product-page adds were
  // counted — so the grid looked like it converted nothing. That gap mattered
  // more once Buy it now landed here, because the grid became a place people
  // buy from rather than only browse.
  const add = () => {
    // The smallest size sold, not literally 1: for a powder, pack 1 is 0.1 g,
    // which is a quantity most of them do not even offer. Tablets are unchanged
    // because their smallest tier IS 1.
    addItem(p.id, 1, smallestPackFor(p));
    funnel.addToCart(p.id, p.name, p.price, 1);
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
  };

  // Buy it now — deliberately identical to the product page's version, in look
  // (`btn-dark` under the red Add to cart) and in destination: `?checkout=1`
  // tells the cart to skip straight to the shipping/payment step rather than
  // showing the basket again. Two buttons with the same words doing two
  // different things is worse than either one alone.
  //
  // Two decisions worth keeping:
  //
  //  • It ADDS to the cart rather than replacing it. Someone with three items
  //    already who taps Buy it now on a fourth means "and this one too", not
  //    "throw the others away" — and silently emptying a cart is unrecoverable
  //    for the customer.
  //
  //  • It only adds when this line isn't in the cart already. addItem()
  //    increments, so pressing Add to cart and then Buy it now — which reads as
  //    one intention, not two — would otherwise buy two of them. Read through
  //    getState() rather than subscribing to `items`: subscribing here would
  //    re-render all thirteen cards every time anything entered the cart.
  const buyNow = () => {
    const inCart = useCart.getState().items.some(i => i.id === p.id && (i.pack ?? 1) === 1);
    if (!inCart) {
      // The smallest size sold, not literally 1: for a powder, pack 1 is 0.1 g,
    // which is a quantity most of them do not even offer. Tablets are unchanged
    // because their smallest tier IS 1.
    addItem(p.id, 1, smallestPackFor(p));
      // Only when something was actually added — firing on a no-op would
      // double-count the item against the add that already recorded it.
      funnel.addToCart(p.id, p.name, p.price, 1);
    }
    // Latches until navigation completes, so a second tap on a slow connection
    // can't fire twice.
    setBuying(true);
    router.push('/cart?checkout=1');
  };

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
        </Link>

        {/* Info — name, sale price, then Add to cart with View details beneath */}
        <div style={{ padding: '18px 18px 20px', flex: 1, display: 'flex', flexDirection: 'column' }}>
          <h3 style={{
            fontSize: 15.5,
            fontWeight: 700,
            lineHeight: 1.25,
            marginBottom: 6,
            fontFamily: 'var(--display)',
          }}>
            <Link href={href} style={{ color: 'var(--ink)', textDecoration: 'none' }}>
              {p.name}
            </Link>
          </h3>
          <p style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.4, marginBottom: 12 }}>
            {p.sub}
          </p>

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

            <button
              type="button"
              className="btn btn-primary btn-block"
              style={{ fontSize: 14 }}
              onClick={add}
              disabled={!inStock}
              /* Names the product, because "Add to cart" repeated down a grid of
                 11 tells a screen-reader user nothing about which one. */
              aria-label={inStock ? `Add ${p.name} to cart` : `${p.name} is out of stock`}
            >
              {!inStock ? 'Out of stock' : added ? 'Added ✓' : 'Add to cart'}
            </button>

            {/* Matches the product page: `btn-dark` beneath the red Add to cart,
                same 10px gap. Black rather than a second red so the two don't
                compete, and so a customer who has seen one screen recognises the
                pair on the other.
                The label drops ", checkout" that the product page carries — at
                135px wide on a phone the full string wraps to two lines and the
                button ends up taller than the one above it.
                Rendered only in stock rather than disabled: a greyed-out
                duplicate under a button already reading "Out of stock" is noise. */}
            {inStock && (
              <button
                type="button"
                className="btn btn-dark btn-block"
                style={{ fontSize: 14, marginTop: 10 }}
                onClick={buyNow}
                disabled={buying}
                aria-label={`Buy ${p.name} now and go to checkout`}
              >
                {buying ? 'Opening checkout…' : 'Buy it now →'}
              </button>
            )}

            {inStock && (
              <Link
                href={href}
                style={{
                  display: 'block', textAlign: 'center', marginTop: 8,
                  fontSize: 12.5, color: 'var(--ink-3)', textDecoration: 'none',
                }}
              >
                View details
              </Link>
            )}
          </div>
        </div>
      </div>
  );
}
