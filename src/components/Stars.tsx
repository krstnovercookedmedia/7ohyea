'use client';

import { useState } from 'react';

/**
 * Star rating — one component for every place stars appear.
 *
 * It used to be two: `/reviews` and `/product/[id]` each declared their own,
 * and they disagreed. The product page drew empty stars as outlines, the
 * reviews page filled them solid grey, so the same four-star review looked
 * like a different rating depending on which page you read it on.
 *
 * ## Display mode renders the true fraction
 *
 * Both copies rounded — `Math.round(4.5)` is 5, so a 4.5 average showed five
 * full stars beside the text "4.5". That overstates, which sits badly in a
 * codebase that otherwise refuses to publish a rating it can't substantiate
 * (see the `aggregateRating` rule). Flooring would understate instead. Neither
 * is necessary: the fill is a clipped overlay, so 4.5 draws exactly four and a
 * half stars and 4.2 draws four and a fifth.
 *
 * ## Interactive mode is keyboard-operable
 *
 * The previous version put `onClick` on bare `<svg>` elements. They took no
 * focus and responded to no key, so the review form's *required* rating field
 * could not be completed without a mouse — the form was unsubmittable by
 * keyboard. Real `<button>`s now, each labelled, with the chosen one marked
 * `aria-pressed`.
 */

const GAP = 2;
const GAP_INTERACTIVE = 4;

/** How much of the five-star row is filled, as a percentage. Clamped to 0–5. */
export function starFillPercent(value: number): number {
  const v = Math.max(0, Math.min(5, Number(value) || 0));
  return (v / 5) * 100;
}

function Star({ size, filled }: { size: number; filled: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden
      fill={filled ? 'var(--amber)' : 'none'}
      stroke={filled ? 'var(--amber)' : 'var(--ink-4)'}
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      style={{ display: 'block', flex: '0 0 auto' }}>
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

interface Props {
  value: number;
  /** Turns the row into a rating picker. */
  interactive?: boolean;
  onChange?: (v: number) => void;
  size?: number;
}

export default function Stars({ value, interactive = false, onChange, size }: Props) {
  const [hover, setHover] = useState(0);

  if (interactive) {
    const px = size ?? 28;
    const shown = hover || value;
    return (
      <span style={{ display: 'inline-flex', gap: GAP_INTERACTIVE }} onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map(i => (
          <button
            key={i}
            type="button"
            className="star-btn"
            aria-label={`${i} star${i === 1 ? '' : 's'}`}
            aria-pressed={value === i}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(0)}
            onClick={() => onChange?.(i)}
          >
            <Star size={px} filled={shown >= i} />
          </button>
        ))}
      </span>
    );
  }

  const px = size ?? 14;
  const width = px * 5 + GAP * 4;
  const pct = starFillPercent(value);
  const rounded = Math.round((Number(value) || 0) * 10) / 10;

  return (
    // Two stacked rows: outlines underneath, filled stars clipped to `pct` on
    // top. The inner row is pinned to the full width so the clip maps to the
    // whole five-star span rather than to the visible slice.
    <span role="img" aria-label={`${rounded} out of 5`}
      style={{ position: 'relative', display: 'inline-block', width, height: px, flex: '0 0 auto' }}>
      <span style={{ position: 'absolute', inset: 0, display: 'flex', gap: GAP }} aria-hidden>
        {[1, 2, 3, 4, 5].map(i => <Star key={i} size={px} filled={false} />)}
      </span>
      <span aria-hidden style={{
        position: 'absolute', top: 0, left: 0, height: px,
        width: `${pct}%`, overflow: 'hidden',
      }}>
        <span style={{ display: 'flex', gap: GAP, width }}>
          {[1, 2, 3, 4, 5].map(i => <Star key={i} size={px} filled />)}
        </span>
      </span>
    </span>
  );
}
