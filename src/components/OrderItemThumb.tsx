'use client';

import Image from 'next/image';
import type { Product } from '@/lib/products';

/**
 * The product photo beside a line item in order history.
 *
 * Both the order list and the order detail page drew the generic "7OH"
 * placeholder tile and never looked at `product.img`, so every order looked
 * identical — which is exactly the wrong place for that, since the photo is how
 * someone recognises which flavour they bought without reading the name.
 *
 * Falls back to the placeholder when a product genuinely has no image, rather
 * than rendering a broken tile.
 *
 * `alt=""` on purpose: the product name sits immediately beside it as text, and
 * a screen reader announcing the name twice is worse than not describing a
 * decorative thumbnail.
 */
export default function OrderItemThumb({ product, size }: { product: Product; size: number }) {
  const radius = size >= 40 ? 8 : 6;

  if (!product.img) {
    return (
      <div className={`ph ${product.tone}`} style={{ width: size, height: size, borderRadius: radius, flexShrink: 0 }}>
        <div className="ph-mark"><span style={{ fontSize: size >= 40 ? 8 : 7 }}>7OH</span></div>
      </div>
    );
  }

  return (
    // White ground and a hairline border to match the shop tiles: the photos are
    // shot on white, so without them a light product floats on the card.
    <div style={{
      width: size, height: size, borderRadius: radius, flexShrink: 0,
      position: 'relative', overflow: 'hidden',
      background: '#fff', border: '1px solid var(--line)',
    }}>
      <Image src={product.img} alt="" fill sizes={`${size}px`} style={{ objectFit: 'cover' }} />
    </div>
  );
}
