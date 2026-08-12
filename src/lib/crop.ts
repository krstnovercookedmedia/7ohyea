// Square-crop geometry for the admin image field.
//
// Kept as pure functions in their own module for two reasons: the arithmetic is
// where cropping actually goes wrong (a rect that rounds one pixel outside the
// source makes the browser silently draw transparent edges), and this is
// importable by a *client* component so it must stay free of `node:` imports —
// same constraint as upload.ts, and asserted by the same test.
//
// Square only. The shop grid renders every tile at 1:1 with `object-fit: cover`,
// so a free-aspect crop would either be re-cropped by the browser anyway or
// leave the owner tuning a rectangle whose edges never appear.

export interface Size { w: number; h: number }
/** A square crop region in the coordinate space of whatever produced it. */
export interface CropRect { x: number; y: number; size: number }

/** Smallest crop we'll allow, in source pixels. Below this the result is unusable. */
export const MIN_CROP_PX = 64;

/**
 * The largest square that fits, centred.
 *
 * Used as the opening position so a portrait photo starts as a full-width centre
 * square rather than something the owner has to drag into place first.
 */
export function largestCenteredSquare({ w, h }: Size): CropRect {
  const size = Math.min(w, h);
  return { x: Math.round((w - size) / 2), y: Math.round((h - size) / 2), size };
}

/**
 * Force a rect inside `bounds`, staying square.
 *
 * Order matters: shrink first, then reposition. Clamping the position before the
 * size lets an oversized rect pin itself to 0,0 and still overhang the far edge,
 * which is the classic version of this bug.
 */
export function clampSquare(r: CropRect, bounds: Size, minPx = MIN_CROP_PX): CropRect {
  const limit = Math.min(bounds.w, bounds.h);
  // A source smaller than the minimum can't satisfy both; the bounds win, because
  // returning a rect larger than the image is never right.
  const size = Math.max(Math.min(minPx, limit), Math.min(Math.round(r.size), limit));
  return {
    size,
    x: Math.min(Math.max(0, Math.round(r.x)), bounds.w - size),
    y: Math.min(Math.max(0, Math.round(r.y)), bounds.h - size),
  };
}

/**
 * Map a rect from the on-screen image to real source pixels.
 *
 * The crop box is dragged in CSS pixels against a scaled-down `<img>`, but the
 * crop has to be taken from the full-resolution bitmap — that's the entire point
 * of cropping before upload rather than after. Scaling up magnifies rounding, so
 * the result is clamped afterwards.
 */
export function toSourcePixels(r: CropRect, displayed: Size, natural: Size): CropRect {
  if (displayed.w <= 0 || displayed.h <= 0) return largestCenteredSquare(natural);
  const scale = natural.w / displayed.w;
  return clampSquare(
    { x: r.x * scale, y: r.y * scale, size: r.size * scale },
    natural,
    Math.min(MIN_CROP_PX, natural.w, natural.h),
  );
}

/**
 * Resize from a corner, keeping the opposite corner pinned.
 *
 * `dx`/`dy` are the pointer delta. A square has one degree of freedom, so the
 * larger of the two axes wins — dragging mostly sideways then behaves the way it
 * looks like it should, instead of averaging the two and feeling sluggish.
 */
export function resizeFromCorner(
  r: CropRect, corner: 'nw' | 'ne' | 'sw' | 'se', dx: number, dy: number, bounds: Size,
): CropRect {
  const west = corner === 'nw' || corner === 'sw';
  const north = corner === 'nw' || corner === 'ne';
  const delta = Math.abs(dx) > Math.abs(dy) ? (west ? -dx : dx) : (north ? -dy : dy);
  const size = r.size + delta;
  // Anchor the corner the pointer isn't holding, so the box grows away from it.
  const x = west ? r.x + r.size - size : r.x;
  const y = north ? r.y + r.size - size : r.y;
  return clampSquare({ x, y, size }, bounds);
}

/**
 * How sharp the result will be once the shop renders it.
 *
 * The upload route re-encodes to a 1200px longest edge, and tiles render around
 * 320px on desktop and full-width on mobile. A crop far below that is worse than
 * no crop at all, so the UI warns instead of letting it happen quietly — which is
 * exactly how the current unccroppable uploads came about.
 */
export function cropQuality(sizePx: number): 'good' | 'soft' | 'poor' {
  if (sizePx >= 800) return 'good';
  if (sizePx >= 400) return 'soft';
  return 'poor';
}
