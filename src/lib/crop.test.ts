import { describe, it, expect } from 'vitest';
import {
  largestCenteredSquare, clampSquare, toSourcePixels, resizeFromCorner,
  cropQuality, withSourceSize, maxSourceSize, minSourceSize, MIN_CROP_PX, type CropRect, type Size,
} from './crop';

// Every bug this can have is silent. A rect one pixel outside the source makes
// the browser draw transparent edges into the WebP; a rect that drifts off square
// gets re-cropped by `object-fit: cover` so the owner's framing is quietly
// ignored. Neither throws, so the invariants are pinned here instead.

const inside = (r: CropRect, b: Size) =>
  r.x >= 0 && r.y >= 0 && r.x + r.size <= b.w && r.y + r.size <= b.h;

describe('largestCenteredSquare', () => {
  it('fills the short edge and centres on the long one', () => {
    expect(largestCenteredSquare({ w: 900, h: 1200 })).toEqual({ x: 0, y: 150, size: 900 });
    expect(largestCenteredSquare({ w: 1200, h: 900 })).toEqual({ x: 150, y: 0, size: 900 });
  });

  it('is the whole frame when already square', () => {
    expect(largestCenteredSquare({ w: 800, h: 800 })).toEqual({ x: 0, y: 0, size: 800 });
  });

  it('stays inside the bounds on an odd-sized source', () => {
    // Rounding a half-pixel offset outward is what pushes the rect over the edge.
    for (const b of [{ w: 901, h: 1201 }, { w: 3, h: 2 }, { w: 1199, h: 1200 }]) {
      expect(inside(largestCenteredSquare(b), b), `${b.w}x${b.h}`).toBe(true);
    }
  });
});

describe('clampSquare', () => {
  const b = { w: 900, h: 1200 };

  it('leaves an already-valid rect alone', () => {
    expect(clampSquare({ x: 100, y: 200, size: 400 }, b)).toEqual({ x: 100, y: 200, size: 400 });
  });

  it('pulls a rect back inside from every direction', () => {
    for (const r of [{ x: -50, y: 100, size: 300 }, { x: 100, y: -50, size: 300 },
                     { x: 800, y: 100, size: 300 }, { x: 100, y: 1100, size: 300 }]) {
      const out = clampSquare(r, b);
      expect(inside(out, b), JSON.stringify(r)).toBe(true);
      expect(out.size).toBe(300);   // repositioned, not shrunk
    }
  });

  it('shrinks before repositioning', () => {
    // The bug: clamp x/y first and an oversized rect pins to 0,0 while still
    // overhanging the far edge. Size has to come down first.
    const out = clampSquare({ x: -200, y: -200, size: 5000 }, b);
    expect(out).toEqual({ x: 0, y: 0, size: 900 });
    expect(inside(out, b)).toBe(true);
  });

  it('never exceeds the short edge', () => {
    expect(clampSquare({ x: 0, y: 0, size: 99999 }, b).size).toBe(900);
  });

  it('enforces a minimum', () => {
    expect(clampSquare({ x: 10, y: 10, size: 1 }, b).size).toBe(MIN_CROP_PX);
  });

  it('lets the bounds beat the minimum on a tiny source', () => {
    // A 20px source cannot honour a 64px floor. Returning a rect bigger than the
    // image would make the crop read past the bitmap.
    const tiny = { w: 20, h: 20 };
    const out = clampSquare({ x: 0, y: 0, size: 1 }, tiny);
    expect(out.size).toBe(20);
    expect(inside(out, tiny)).toBe(true);
  });

  it('returns integers, since it indexes pixels', () => {
    const out = clampSquare({ x: 10.6, y: 20.4, size: 300.5 }, b);
    for (const v of [out.x, out.y, out.size]) expect(Number.isInteger(v)).toBe(true);
  });
});

describe('toSourcePixels', () => {
  it('scales a displayed rect up to full resolution', () => {
    // 450px-wide preview of a 900px-wide source: everything doubles.
    const out = toSourcePixels({ x: 50, y: 100, size: 200 },
                               { w: 450, h: 600 }, { w: 900, h: 1200 });
    expect(out).toEqual({ x: 100, y: 200, size: 400 });
  });

  it('is identity when the preview is full size', () => {
    const r = { x: 10, y: 20, size: 300 };
    expect(toSourcePixels(r, { w: 900, h: 1200 }, { w: 900, h: 1200 })).toEqual(r);
  });

  it('keeps the scaled rect inside the source', () => {
    // Scaling magnifies rounding, so a rect flush against the preview edge is
    // exactly the case that lands a pixel outside the bitmap.
    const displayed = { w: 377, h: 503 };
    const natural = { w: 3024, h: 4032 };
    const r = largestCenteredSquare(displayed);
    const out = toSourcePixels(r, displayed, natural);
    expect(inside(out, natural)).toBe(true);
  });

  it('falls back to a centred square when the preview has no size yet', () => {
    // First render, before layout: dividing by zero would give NaN and the crop
    // would come out blank rather than erroring.
    const natural = { w: 900, h: 1200 };
    for (const d of [{ w: 0, h: 0 }, { w: 0, h: 600 }]) {
      const out = toSourcePixels({ x: 1, y: 1, size: 1 }, d, natural);
      expect(out).toEqual(largestCenteredSquare(natural));
    }
  });
});

describe('resizeFromCorner', () => {
  const b = { w: 1000, h: 1000 };
  const r = { x: 200, y: 200, size: 400 };

  it('grows away from the anchored corner', () => {
    // Dragging the SE corner outward leaves the NW corner where it was.
    const se = resizeFromCorner(r, 'se', 100, 100, b);
    expect(se).toEqual({ x: 200, y: 200, size: 500 });
    // Dragging NW outward keeps the SE corner pinned instead.
    const nw = resizeFromCorner(r, 'nw', -100, -100, b);
    expect(nw.size).toBe(500);
    expect(nw.x + nw.size).toBe(r.x + r.size);
    expect(nw.y + nw.size).toBe(r.y + r.size);
  });

  it('follows the dominant axis', () => {
    // One degree of freedom, so a mostly-sideways drag should track sideways
    // rather than averaging both and feeling half-speed.
    expect(resizeFromCorner(r, 'se', 120, 5, b).size).toBe(520);
    expect(resizeFromCorner(r, 'se', 5, 120, b).size).toBe(520);
  });

  it('stays square and inside on an extreme drag', () => {
    for (const c of ['nw', 'ne', 'sw', 'se'] as const) {
      for (const [dx, dy] of [[9999, 9999], [-9999, -9999], [9999, -9999]]) {
        const out = resizeFromCorner(r, c, dx, dy, b);
        expect(inside(out, b), `${c} ${dx},${dy}`).toBe(true);
        expect(out.size).toBeGreaterThanOrEqual(MIN_CROP_PX);
      }
    }
  });
});

describe('cropQuality', () => {
  it('warns when the crop is too small for the tile it lands in', () => {
    // Tiles render ~320px on desktop and full width on mobile. This is the
    // check whose absence produced uploads that could not be cropped at all.
    expect(cropQuality(900)).toBe('good');
    expect(cropQuality(800)).toBe('good');
    expect(cropQuality(500)).toBe('soft');
    expect(cropQuality(399)).toBe('poor');
    expect(cropQuality(150)).toBe('poor');
  });
});

describe('withSourceSize', () => {
  // The owner types the size they want the file to be. The box lives in
  // displayed pixels, so this is the conversion back — and it has to keep the
  // framing they already chose.
  const displayed = { w: 378, h: 504 };
  const natural = { w: 3024, h: 4032 };
  const start = largestCenteredSquare(displayed);

  const sourceOf = (r: CropRect) => toSourcePixels(r, displayed, natural).size;

  it('hits the requested size within a pixel or two', () => {
    for (const want of [800, 1200, 1600, 2400]) {
      const got = sourceOf(withSourceSize(start, displayed, natural, want));
      expect(Math.abs(got - want), `asked ${want}, got ${got}`).toBeLessThanOrEqual(8);
    }
  });

  it('keeps the centre put, so typing a size does not reframe the shot', () => {
    const centre = (r: CropRect) => [r.x + r.size / 2, r.y + r.size / 2];
    const moved = clampSquare({ x: 40, y: 200, size: 200 }, displayed);
    const [cx, cy] = centre(moved);
    const [nx, ny] = centre(withSourceSize(moved, displayed, natural, 900));
    expect(Math.abs(nx - cx)).toBeLessThanOrEqual(1);
    expect(Math.abs(ny - cy)).toBeLessThanOrEqual(1);
  });

  it('clamps above the largest square the source can give', () => {
    // Portrait 3024x4032 can only ever yield 3024.
    const got = sourceOf(withSourceSize(start, displayed, natural, 99999));
    expect(got).toBeLessThanOrEqual(maxSourceSize(natural));
    expect(got).toBeGreaterThan(3000);
  });

  it('clamps below the minimum instead of collapsing', () => {
    const r = withSourceSize(start, displayed, natural, 0);
    expect(r.size).toBeGreaterThan(0);
    expect(sourceOf(r)).toBeGreaterThanOrEqual(MIN_CROP_PX - 8);
  });

  it('survives junk without moving the box', () => {
    for (const v of [NaN, -50, Infinity]) {
      const r = withSourceSize(start, displayed, natural, v);
      expect(Number.isFinite(r.x) && Number.isFinite(r.y) && Number.isFinite(r.size), String(v)).toBe(true);
      expect(r.size).toBeGreaterThan(0);
    }
  });

  it('does nothing before the preview has been measured', () => {
    expect(withSourceSize(start, { w: 0, h: 0 }, natural, 900)).toEqual(start);
  });
});

describe('maxSourceSize', () => {
  it('is the short edge', () => {
    expect(maxSourceSize({ w: 3024, h: 4032 })).toBe(3024);
    expect(maxSourceSize({ w: 4032, h: 3024 })).toBe(3024);
  });
});

describe('typed sizes come back exactly', () => {
  // The point of the size field is that the number entered is the number
  // produced. Rounding the box to whole CSS pixels first broke that: at a
  // preview scale of ~8.6x, "800" came back as 801 and "1200" as 1198.
  const displayed = { w: 351, h: 468 };     // 52vh preview of a 3024x4032 photo
  const natural = { w: 3024, h: 4032 };
  const start = largestCenteredSquare(displayed);

  it('round-trips the requested size to the pixel', () => {
    for (const want of [400, 800, 1200, 1600, 2000, 3024]) {
      const got = toSourcePixels(withSourceSize(start, displayed, natural, want), displayed, natural).size;
      expect(got, `asked ${want}`).toBe(want);
    }
  });

  it('still returns whole pixels in source space', () => {
    const r = toSourcePixels(withSourceSize(start, displayed, natural, 777), displayed, natural);
    for (const v of [r.x, r.y, r.size]) expect(Number.isInteger(v)).toBe(true);
  });
});

describe('minSourceSize', () => {
  it('reports the floor the box actually enforces, not the nominal one', () => {
    // 24 display px at ~8.6x is ~207 source px, well above MIN_CROP_PX.
    expect(minSourceSize({ w: 351, h: 468 }, { w: 3024, h: 4032 })).toBe(207);
  });

  it('falls back to the nominal minimum on a 1:1 preview', () => {
    expect(minSourceSize({ w: 3024, h: 4032 }, { w: 3024, h: 4032 })).toBe(MIN_CROP_PX);
  });

  it('is safe before the preview is measured', () => {
    expect(minSourceSize({ w: 0, h: 0 }, { w: 900, h: 1200 })).toBe(MIN_CROP_PX);
  });
});
