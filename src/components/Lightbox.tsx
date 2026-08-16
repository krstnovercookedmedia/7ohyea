'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * A full-screen image viewer that opens over the page.
 *
 * Replaces opening the file in a new tab. A new tab gets pinch-zoom for free
 * and needs no code, but it drops the customer out of the product page and on a
 * phone leaves a stray tab behind — so this has to earn that back, which means
 * getting the boring parts right:
 *
 * • **Escape, the backdrop and a visible ✕ all close it.** Any one of those
 *   missing and someone is stuck in a full-screen image.
 * • **Focus moves in and comes back out.** The close button is focused on open,
 *   Tab is cycled inside the dialog, and focus returns to whatever opened it.
 *   Without the last part a keyboard user lands back at the top of the document.
 * • **The page behind does not scroll.** Set on `document.body` in an effect
 *   rather than in a stylesheet — a CSS rule keyed on some global attribute
 *   would also lock pages that never open this.
 * • **Zoom is a button, not a gesture.** Pinch-zoom inside a `position: fixed`
 *   overlay is unreliable across mobile browsers, and this exists so someone can
 *   read a certificate. Fitted by default; zoomed renders at natural size in a
 *   scrollable box, which is pannable with a finger or a trackpad.
 *
 * Prev/next are here because the first thing it is used for is a two-page lab
 * report, and closing the viewer to reach page 2 would be silly.
 */
export default function Lightbox({
  images,
  index,
  alt,
  onIndex,
  onClose,
}: {
  images: string[];
  index: number;
  alt: string;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Whatever had focus when this opened, so it can be given back.
  const openerRef = useRef<Element | null>(null);

  const src = images[index];
  const many = images.length > 1;

  const go = useCallback((d: number) => {
    if (!many) return;
    setZoomed(false);            // a new image starts fitted, not mid-pan
    onIndex((index + d + images.length) % images.length);
  }, [index, images.length, many, onIndex]);

  useEffect(() => {
    openerRef.current = document.activeElement;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key === 'ArrowRight') { go(1); return; }
      if (e.key === 'ArrowLeft') { go(-1); return; }
      if (e.key !== 'Tab') return;
      // Keep Tab inside the dialog. Without this, focus walks off into the page
      // underneath, which is still there and still tabbable.
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };

    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      (openerRef.current as HTMLElement | null)?.focus?.();
    };
  }, [go, onClose]);

  // Portalled to <body>, and this is not tidiness. Rendered in place, the dialog
  // sits inside the product page's markup, so its z-index competes only within
  // whatever stacking context its ancestors created — and it LOST. The sticky
  // header (z-index 100), the sticky buy bar, the chat button (120) and the
  // mobile tab bar all painted on top of a "full screen" viewer, and were
  // tappable through it. Verified on a phone-sized screenshot before the fix:
  // header, buy bar and all four tabs visible over the image.
  //
  // document.body has no such ancestors, so one number decides it. 9999 clears
  // everything above: the highest in globals.css is 9998.
  if (!src || typeof document === 'undefined') return null;

  const iconBtn: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    minWidth: 44, minHeight: 44, padding: '0 12px',
    borderRadius: 'var(--r-pill)', border: '1px solid rgba(255,255,255,.25)',
    background: 'rgba(0,0,0,.55)', color: '#fff',
    fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600, cursor: 'pointer',
  };

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${alt} — full size${many ? `, image ${index + 1} of ${images.length}` : ''}`}
      // Clicking the backdrop closes. The check keeps a click that started on the
      // image (or on a control) from closing it, which is the usual bug here.
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(12,12,12,.94)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 16,
      }}
    >
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label="Close full-size image"
        style={{ ...iconBtn, position: 'absolute', top: 14, right: 14, zIndex: 2 }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
        Close
      </button>

      {/* The image. Plain <img>, not next/image: this is a full-size view of a
          document, and the optimizer's job is to make images smaller. */}
      <div
        onClick={() => setZoomed(z => !z)}
        style={{
          maxWidth: '100%', maxHeight: '100%',
          overflow: zoomed ? 'auto' : 'hidden',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: zoomed ? 'zoom-out' : 'zoom-in',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          style={zoomed
            ? { width: 'auto', maxWidth: 'none', height: 'auto', display: 'block' }
            : { maxWidth: '100%', maxHeight: 'calc(100vh - 120px)', width: 'auto', height: 'auto', objectFit: 'contain', display: 'block' }}
        />
      </div>

      {/* Controls sit along the bottom, clear of the ✕ and inside the thumb zone. */}
      <div style={{
        // Clear of the iPhone home indicator, which would otherwise sit on top
        // of the row these controls live in.
        position: 'absolute', left: 0, right: 0,
        bottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap',
        padding: '0 14px',
      }}>
        {many && (
          <button type="button" onClick={() => go(-1)} aria-label="Previous image" style={iconBtn}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
        )}
        <button type="button" onClick={() => setZoomed(z => !z)}
          aria-pressed={zoomed}
          style={iconBtn}>
          {zoomed ? 'Fit to screen' : 'Zoom in'}
        </button>
        {many && (
          <>
            <span aria-hidden="true" style={{ color: 'rgba(255,255,255,.75)', fontSize: 13, minWidth: 52, textAlign: 'center' }}>
              {index + 1} / {images.length}
            </span>
            <button type="button" onClick={() => go(1)} aria-label="Next image" style={iconBtn}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 18l6-6-6-6" />
              </svg>
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
