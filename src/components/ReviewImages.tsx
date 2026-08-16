'use client';

import { useState } from 'react';
import Lightbox from './Lightbox';

/**
 * The row of customer photos under a review.
 *
 * Shared by the product page and /reviews, which drew the same markup twice.
 *
 * WHY THIS IS A COMPONENT AND NOT A `.map()`: a URL that no longer resolves used
 * to render as a broken-image box, complete with the browser's torn-page icon and
 * a smear of alt text. That is worse than showing nothing — it reads as a bug on
 * a page whose whole job is to look trustworthy. The image column holds URLs, and
 * a URL can stop resolving for reasons nothing here controls: an object deleted
 * from the bucket, a bucket flipped back to private, a row edited by hand in the
 * SQL editor with a filename that was never uploaded.
 *
 * So a tile that fails to load removes itself, and if every tile in a review
 * fails the row disappears with them rather than leaving an empty gap. The review
 * text — the part that matters — is untouched either way.
 *
 * `onError` fires for a 404, a 403 and a decode failure alike, which is the whole
 * set we care about. It cannot fire before paint on a cached-broken image, so a
 * tile may flash briefly; that is still better than one that stays.
 *
 * Tapping a tile opens the shared Lightbox rather than the file in a new tab —
 * the same viewer the product gallery uses, so the gesture means one thing
 * across the site. `images` is the FILTERED list, so a photo that failed to load
 * is not something the viewer can page onto.
 */
export default function ReviewImages({ images }: { images: unknown }) {
  const urls = Array.isArray(images) ? images.filter((s): s is string => typeof s === 'string' && !!s) : [];
  const [broken, setBroken] = useState<string[]>([]);
  // Which photo the viewer is showing, or null when it is closed.
  const [open, setOpen] = useState<number | null>(null);

  const shown = urls.filter(u => !broken.includes(u));
  if (shown.length === 0) return null;

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
      {shown.map((src, i) => (
        // A button opening the viewer over the page, not a link to a new tab.
        // Matches the product gallery, and keeps the reader in the reviews they
        // were part-way through — a new tab on a phone leaves a stray tab behind
        // and loses their place in a long list.
        <button
          key={src}
          type="button"
          onClick={() => setOpen(i)}
          aria-label={`View review photo ${i + 1} of ${shown.length} full size`}
          style={{ display: 'block', lineHeight: 0, padding: 0, border: 0, background: 'none', cursor: 'zoom-in' }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="Photo from this review" loading="lazy" width={92} height={92}
            onError={() => setBroken(b => (b.includes(src) ? b : [...b, src]))}
            style={{ width: 92, height: 92, objectFit: 'cover', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)', background: 'var(--line-2)' }} />
        </button>
      ))}
      {open !== null && (
        <Lightbox
          images={shown}
          index={Math.min(open, shown.length - 1)}
          alt="Photo from this review"
          onIndex={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
