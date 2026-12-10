'use client';

import { createContext, useContext } from 'react';
import type { Product } from '@/lib/products';

/**
 * 🔴 The product the SERVER already looked up for this URL, handed to the client page.
 *
 * `product/[id]/page.tsx` is a client component that starts from the bundled
 * `PRODUCTS` and swaps in `/api/products` once it lands. A product added through
 * /admin is not in the bundle, so until that fetch returned the page fell back to
 * `products[0]` — the 15 mg Berry Cherry tablet — and the server-rendered HTML
 * (what a link preview, a crawler or a slow connection sees) said so too.
 * Reported on the 25 mg Full Spectrum Mint Berry link from a backlink.
 *
 * The layout resolves the real product from the live catalogue (it already does,
 * for metadata and JSON-LD) and passes it here, so the first render, server and
 * client, is the right product.
 */
const ProductSeedContext = createContext<Product | null>(null);

export function ProductSeedProvider({ product, children }: { product: Product; children: React.ReactNode }) {
  return <ProductSeedContext.Provider value={product}>{children}</ProductSeedContext.Provider>;
}

export function useProductSeed(): Product | null {
  return useContext(ProductSeedContext);
}
