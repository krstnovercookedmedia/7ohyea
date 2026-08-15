'use client';

import { useFavorites, useIsFavorite } from '@/lib/favorites';

interface Props {
  id: string;
  /** Product name, so the button's accessible name says which product. */
  name: string;
  /** 'card' floats over a product tile; 'row' sits in the buy row of controls. */
  variant?: 'card' | 'row';
}

/**
 * Save/unsave a product.
 *
 * Accessibility notes, since a heart icon is easy to ship unusable:
 * - `aria-pressed` carries the state. A screen reader otherwise hears the same
 *   "Save" whether or not it's already saved. Both variants are icon-only, so
 *   for everyone else the state is the fill: an outlined heart is unsaved, a
 *   solid amber one is saved.
 * - The accessible name includes the product name. On a grid of thirteen cards,
 *   thirteen buttons all called "Save" identify nothing.
 * - The SVG is `aria-hidden`; the name comes from the label, not the glyph.
 * - `:focus-visible` styling comes from globals.css — the default ring is
 *   invisible against the dark card tint.
 */
export default function FavoriteButton({ id, name, variant = 'card' }: Props) {
  const toggle = useFavorites(s => s.toggle);
  const { saved } = useIsFavorite(id);

  const label = saved ? `Remove ${name} from saved` : `Save ${name}`;

  return (
    <button
      type="button"
      className={`fav-btn fav-btn-${variant}`}
      aria-pressed={saved}
      aria-label={label}
      title={label}
      onClick={e => {
        // Cards are wrapped in a Link — without this, saving navigates.
        e.preventDefault();
        e.stopPropagation();
        toggle(id);
      }}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"
        fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21.2l7.7-7.7 1.1-1.1a5.5 5.5 0 0 0 0-7.8z" />
      </svg>
    </button>
  );
}
