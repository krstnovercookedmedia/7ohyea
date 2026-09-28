'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * The product page's buy action, pinned to the bottom on mobile.
 *
 * Measured on a 390×844 screen, the inline Add-to-cart button sits 1.58 screens
 * down the product page — below the fold, under a full-width image. Scroll past
 * it to read the description, the tabs or the reviews and there is no way to buy
 * without scrolling back up. On a store where nearly all traffic is mobile that
 * is the most expensive gap on the page.
 *
 * Shown whenever the real button is off screen, in either direction. The
 * alternative — only after scrolling *past* it — leaves the first screen and a
 * half with no buy affordance at all, which is the problem this is here to fix.
 *
 * It mirrors the inline control rather than replacing it: same qty, same handler,
 * same total. Nothing is duplicated except the pixels.
 *
 * Sits directly above the tab bar (`bottom: var(--bottom-nav-h)`) so the two
 * stack instead of overlapping, and is hidden at ≥769px where the buy box is
 * already beside the image.
 */
interface Props {
  /** The inline buy row. The bar shows while this is out of view. */
  anchorRef: React.RefObject<HTMLElement | null>;
  name: string;
  total: number;
  qty: number;
  maxQty: number;
  onQty: (n: number) => void;
  onAdd: () => void;
  added: boolean;
  inStock: boolean;
}

export default function StickyBuyBar({
  anchorRef, name, total, qty, maxQty, onQty, onAdd, added, inStock,
}: Props) {
  const [show, setShow] = useState(false);
  // Portalled to <body>, and that is not cosmetic. The product page's outer
  // element is an AnimateIn wrapper carrying `transform`, and a transformed
  // ancestor becomes the containing block for `position: fixed` — so rendered in
  // place the bar pinned itself to the bottom of the *page* (measured 2756px
  // down) instead of the viewport, silently, on mobile only. Fixed chrome does
  // not belong inside animated content.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    const el = anchorRef.current;
    if (!el) return;
    // IntersectionObserver rather than a scroll listener: no work on the main
    // thread between crossings, which matters on the mid-range Android where a
    // scroll handler firing every frame is felt.
    const io = new IntersectionObserver(
      ([entry]) => setShow(!entry.isIntersecting),
      { rootMargin: '-70px 0px -120px 0px' },   // discount the header and the bar itself
    );
    io.observe(el);
    return () => io.disconnect();
  }, [anchorRef]);

  // Tell the page a buy bar is on screen, so the chat button can lift above it.
  // An attribute rather than the chat button working it out itself: the bar is
  // portalled to <body> and mounts in no fixed order relative to the chat
  // widget, so a sibling selector would work or not depending on mount order.
  // Cleared on unmount, or leaving the product page would strand the offset.
  useEffect(() => {
    const root = document.documentElement;
    if (show) root.setAttribute('data-buybar', '1');
    else root.removeAttribute('data-buybar');
    return () => root.removeAttribute('data-buybar');
  }, [show]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="sticky-buy"
      data-show={show ? '1' : '0'}
      // Hidden from assistive tech while off screen: the real control is in the
      // page, and announcing a second "Add to cart" for the same product is
      // noise, not help.
      aria-hidden={!show}
    >
      <div className="sticky-buy-inner">
        {/* 🔴 The sizing lives in `.sticky-buy-name` / `.sticky-buy-add`, NOT
            inline. An inline style outranks a media query, which is the trap
            this codebase has recorded eight times — and it is what made the
            button unfixable from CSS here. */}
        <div className="sticky-buy-name">
          <div style={{
            fontSize: 11.5, color: 'var(--ink-3)', whiteSpace: 'nowrap',
            overflow: 'hidden', textOverflow: 'ellipsis',
          }}>{name}</div>
          <div className="tnum" style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2 }}>
            ${(total).toFixed(2)}
          </div>
        </div>

        <div className="sticky-buy-qty">
          <button type="button" onClick={() => onQty(Math.max(1, qty - 1))}
            aria-label="Decrease quantity" disabled={qty <= 1}>−</button>
          <span className="tnum" aria-live="polite">{qty}</span>
          <button type="button" onClick={() => onQty(Math.min(maxQty, qty + 1))}
            aria-label="Increase quantity" disabled={qty >= maxQty}>+</button>
        </div>

        <button className="btn btn-primary sticky-buy-add" onClick={onAdd} disabled={!inStock}
          style={{ opacity: inStock ? 1 : 0.6 }}>
          {!inStock ? 'Out of stock' : added ? 'Added ✓' : 'Add to cart'}
        </button>
      </div>
    </div>,
    document.body,
  );
}
