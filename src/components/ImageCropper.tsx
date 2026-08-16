'use client';

import { useEffect, useRef, useState, useCallback, useId } from 'react';
import {
  largestCenteredSquare, clampSquare, toSourcePixels, resizeFromCorner, cropQuality,
  withSourceSize, maxSourceSize, minSourceSize, type CropRect, type Size,
} from '@/lib/crop';
import { MAX_IMAGE_EDGE } from '@/lib/upload';

// Square-crop step shown between picking a file and uploading it.
//
// It exists because the upload route re-encodes to a MAX_IMAGE_EDGE longest edge,
// which is one-way: a photo with the subject small in frame arrives at ~1200px,
// the subject is then a couple of hundred pixels, and there is no resolution left
// to crop with afterwards. Cropping here happens against the full-resolution
// bitmap, so nothing is thrown away before the owner has framed it.
//
// Square because the shop grid is 1:1 with `object-fit: cover`. A free-aspect box
// would let the owner tune edges the browser then crops off anyway.

const HANDLES = ['nw', 'ne', 'sw', 'se'] as const;
type Handle = typeof HANDLES[number];

/** Draw `crop` (in source pixels) out of `img` as a WebP blob. */
async function cropToBlob(img: HTMLImageElement, crop: CropRect): Promise<Blob | null> {
  // Cap at the same edge the server would resize to. The crop is square, so an
  // output above this would just be resized down again server-side — one resize
  // instead of two keeps it sharper and the upload well under MAX_UPLOAD_BYTES.
  const out = Math.min(crop.size, MAX_IMAGE_EDGE);
  const canvas = document.createElement('canvas');
  canvas.width = out; canvas.height = out;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  // Source coords come from the <img>, whose naturalWidth/Height are already
  // EXIF-oriented — so drawing from it keeps the rotation the owner saw. Reading
  // the raw file into a bitmap instead would crop a sideways phone photo.
  ctx.drawImage(img, crop.x, crop.y, crop.size, crop.size, 0, 0, out, out);
  return new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/webp', 0.92));
}

export default function ImageCropper({
  file, onCancel, onCropped, onUseWhole,
}: {
  file: File;
  onCancel: () => void;
  onCropped: (cropped: File) => void;
  /**
   * Offered when the caller can accept an uncropped image. Absent for the main
   * product image, whose tile is square and must be filled; present for gallery
   * images, where the thing being uploaded is often a portrait lab certificate
   * that a square crop would destroy.
   */
  onUseWhole?: (original: File) => void;
}) {
  const [url, setUrl] = useState<string>('');
  const [natural, setNatural] = useState<Size | null>(null);
  // The rendered size of the <img>, in state rather than read from the ref at
  // render time. Reading a ref during render is both a React rule violation and
  // wrong here: the value wouldn't re-render when the element resizes, so the
  // displayed→source mapping would silently drift.
  const [displayed, setDisplayed] = useState<Size | null>(null);
  const [rect, setRect] = useState<CropRect | null>(null);   // in displayed px
  // Previous measurement, so a resize can rescale the box instead of leaving it
  // pointing at a different part of the photo. A ref is fine here — it's only
  // touched from the observer callback, never during render.
  const prevDisplayed = useRef<Size | null>(null);
  const [busy, setBusy] = useState(false);
  // The size field is a string, not a number bound straight to the rect. A
  // controlled numeric input that clamps on every keystroke is unusable: typing
  // "800" clamps at "8" to the minimum and you can never reach the value you
  // wanted. So it holds raw text and commits on blur or Enter.
  const [sizeText, setSizeText] = useState('');
  const [editingSize, setEditingSize] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const drag = useRef<{ mode: 'move' | Handle; x: number; y: number; start: CropRect } | null>(null);
  const sizeId = useId();

  // Object URL rather than a data URL: a 12 MP photo base64-encodes to ~16 MB of
  // string, which is a visible stall before the dialog even appears.
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const applyMeasure = useCallback((next: Size) => {
    if (next.w <= 0 || next.h <= 0) return;
    const prev = prevDisplayed.current;
    prevDisplayed.current = next;
    setDisplayed(next);
    if (prev && prev.w > 0 && Math.abs(prev.w - next.w) > 0.5) {
      const k = next.w / prev.w;
      setRect(r => (r ? clampSquare({ x: r.x * k, y: r.y * k, size: r.size * k }, next, 24) : r));
    }
  }, []);

  const onLoad = () => {
    const el = imgRef.current;
    if (!el) return;
    setNatural({ w: el.naturalWidth, h: el.naturalHeight });
    applyMeasure({ w: el.clientWidth, h: el.clientHeight });
    setRect(largestCenteredSquare({ w: el.clientWidth, h: el.clientHeight }));
  };

  // The preview is `max-width: 100%`, so anything that changes the modal width
  // changes the mapping between box and source pixels.
  useEffect(() => {
    const el = imgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => applyMeasure({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [url, applyMeasure]);

  // One handler, with the mode read off `data-mode`, rather than a
  // `onPointerDown(mode)` factory. The factory form is called during render, so
  // the ref write inside it counts as touching a ref while rendering — a real
  // rule violation even though the closure only ever runs on a pointer event.
  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!rect) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const mode = (e.currentTarget.dataset.mode || 'move') as 'move' | Handle;
    drag.current = { mode, x: e.clientX, y: e.clientY, start: rect };
  }, [rect]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const bounds = prevDisplayed.current;
    if (!bounds) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    setRect(d.mode === 'move'
      ? clampSquare({ ...d.start, x: d.start.x + dx, y: d.start.y + dy }, bounds, 24)
      : resizeFromCorner(d.start, d.mode, dx, dy, bounds));
  }, []);

  const endDrag = () => { drag.current = null; };

  // Source-pixel crop, which is both what gets drawn and what the warning is
  // based on — so the number shown is the number produced.
  const source = rect && natural && displayed ? toSourcePixels(rect, displayed, natural) : null;
  const quality = source ? cropQuality(source.size) : 'good';

  const maxSize = natural ? maxSourceSize(natural) : 0;
  // The real floor, which is set by the box's display-space minimum rather than
  // MIN_CROP_PX. Advertising 64 while silently producing ~200 is the kind of
  // small lie that makes a field feel broken.
  const minSize = displayed && natural ? minSourceSize(displayed, natural) : 64;

  // While the field is focused the owner's text wins; otherwise it tracks the box
  // so dragging updates the number and vice versa.
  const shownSize = editingSize ? sizeText : (source ? String(source.size) : '');

  const applySize = (raw: string) => {
    if (!rect || !displayed || !natural) return;
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n)) { setSizeText(source ? String(source.size) : ''); return; }
    setRect(withSourceSize(rect, displayed, natural, n));
  };

  const confirm = async () => {
    const img = imgRef.current;
    if (!img || !source) return;
    setBusy(true);
    const blob = await cropToBlob(img, source);
    setBusy(false);
    if (!blob) { onCancel(); return; }
    // Renamed to .webp so the extension matches the bytes. validateUpload() and
    // the server both go on the mime type, but a file called .jpeg containing
    // WebP is the kind of thing that confuses whoever debugs this next.
    const name = file.name.replace(/\.[^.]+$/, '') + '.webp';
    onCropped(new File([blob], name, { type: 'image/webp' }));
  };

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Crop image"
      style={{
        position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,.72)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
      }}
      onClick={onCancel}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--card)', borderRadius: 'var(--r)', padding: 20,
          maxWidth: 'min(620px, 100%)', width: '100%',
          maxHeight: '100%', overflowY: 'auto',
        }}
      >
        <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px' }}>Crop to a square</h2>
        <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: '0 0 14px' }}>
          Drag the box to frame the product. Shop tiles are square, so whatever
          you leave outside the box is cropped off anyway.
        </p>

        <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', lineHeight: 0, touchAction: 'none',
                      // Clips the crop box's 9999px dim to the photo. Without it the
                      // spread covers the modal card and the whole dialog looks greyed out.
                      overflow: 'hidden' }}>
          {/* Plain <img>: the source is a local object URL, which next/image
              cannot process, and there is nothing to optimise about a preview
              that exists for a few seconds. */}
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imgRef} src={url} alt="" onLoad={onLoad}
              style={{ maxWidth: '100%', maxHeight: '52vh', display: 'block', userSelect: 'none' }}
              draggable={false}
            />
          ) : null}

          {rect && (
            <div
              data-mode="move"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              style={{
                position: 'absolute', left: rect.x, top: rect.y, width: rect.size, height: rect.size,
                // White alone is invisible: every product photo in this shop is
                // shot on white, so the outline needs a dark edge to read against
                // it. The 9999px spread is the dim outside the box.
                border: '2px solid #fff',
                outline: '1px solid rgba(0,0,0,.55)',
                boxShadow: '0 0 0 9999px rgba(0,0,0,.45), inset 0 0 0 1px rgba(0,0,0,.35)',
                cursor: 'move', touchAction: 'none',
              }}
            >
              {HANDLES.map(h => (
                <div
                  key={h}
                  data-mode={h}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  style={{
                    position: 'absolute', width: 18, height: 18, background: '#fff',
                    // Same reason as the box outline — a white square on a white
                    // photo can't be found by eye.
                    border: '1px solid rgba(0,0,0,.5)',
                    boxSizing: 'border-box',
                    borderRadius: 2, touchAction: 'none',
                    // Inset, not overhanging: the container clips overflow, so a
                    // negative offset would hide the handles at the photo's edges —
                    // exactly where the default full-width crop puts them.
                    top:    h[0] === 'n' ? 0 : undefined,
                    bottom: h[0] === 's' ? 0 : undefined,
                    left:   h[1] === 'w' ? 0 : undefined,
                    right:  h[1] === 'e' ? 0 : undefined,
                    cursor: h === 'nw' || h === 'se' ? 'nwse-resize' : 'nesw-resize',
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {source && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <label htmlFor={sizeId} style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Size</label>
              <input
                id={sizeId}
                type="number" inputMode="numeric"
                min={minSize} max={maxSize} step={10}
                value={shownSize}
                onFocus={() => { setEditingSize(true); setSizeText(String(source.size)); }}
                onChange={e => { setSizeText(e.target.value); }}
                onBlur={e => { setEditingSize(false); applySize(e.target.value); }}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); applySize(sizeText); (e.target as HTMLInputElement).blur(); }
                  if (e.key === 'Escape') { e.stopPropagation(); setEditingSize(false); }
                }}
                style={{
                  width: 88, padding: '6px 8px', fontFamily: 'var(--mono)', fontSize: 12.5,
                  border: '1px solid var(--line)', borderRadius: 'var(--r-sm)',
                  background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
                }}
              />
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>px square</span>
              {[800, 1200].filter(v => v <= maxSize).map(v => (
                <button key={v} type="button" className="btn btn-ghost btn-sm"
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => { setEditingSize(false); applySize(String(v)); }}>
                  {v}
                </button>
              ))}
              <button type="button" className="btn btn-ghost btn-sm"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => { setEditingSize(false); applySize(String(maxSize)); }}>
                Max ({maxSize})
              </button>
            </div>
            <p style={{
              fontSize: 12.5, margin: '8px 0 0',
              color: quality === 'poor' ? 'var(--forest)' : quality === 'soft' ? 'var(--warn)' : 'var(--ink-3)',
            }}>
              {source.size} × {source.size} px
              {quality === 'good' && ' · sharp at every tile size'}
              {quality === 'soft' && ' · a little soft on large screens; a wider crop would help'}
              {quality === 'poor' && ' · too small, this will look blurry in the shop. Crop wider, or reshoot closer.'}
              {source.size > MAX_IMAGE_EDGE && ` · saved at ${MAX_IMAGE_EDGE}px, the most the store keeps`}
            </p>
          </>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          {onUseWhole && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onUseWhole(file)} disabled={busy}>
              Use whole image
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={confirm} disabled={busy || !source}>
            {busy ? 'Cropping…' : 'Crop & upload'}
          </button>
        </div>
      </div>
    </div>
  );
}
