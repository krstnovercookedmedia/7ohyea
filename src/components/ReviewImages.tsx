'use client';

import { useState } from 'react';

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
 */
export default function ReviewImages({ images }: { images: unknown }) {
  const urls = Array.isArray(images) ? images.filter((s): s is string => typeof s === 'string' && !!s) : [];
  const [broken, setBroken] = useState<string[]>([]);

  const shown = urls.filter(u => !broken.includes(u));
  if (shown.length === 0) return null;

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
      {shown.map(src => (
        // Opens the full image in a new tab rather than a lightbox: one tap on a
        // phone, no focus trap to get wrong, and it works with the image saved.
        <a key={src} href={src} target="_blank" rel="noreferrer noopener"
          style={{ display: 'block', lineHeight: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="Photo from this review" loading="lazy" width={92} height={92}
            onError={() => setBroken(b => (b.includes(src) ? b : [...b, src]))}
            style={{ width: 92, height: 92, objectFit: 'cover', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)', background: 'var(--line-2)' }} />
        </a>
      ))}
    </div>
  );
}
