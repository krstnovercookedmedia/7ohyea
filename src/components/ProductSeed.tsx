'use client';

import { createContext, useContext } from 'react';
import type { Product } from '@/lib/products';
import type { ProductReviews } from '@/lib/reviewTypes';

/**
 * 🔴 What the SERVER already looked up for this URL, handed to the client page.
 *
 * `product/[id]/page.tsx` is a client component, so whatever its state starts
 * as IS the server-rendered HTML — what a link preview, a crawler or a slow
 * connection sees. Three things used to start wrong there:
 *
 *  • the product — it started from the bundled `PRODUCTS`, so a product added
 *    through /admin rendered as `products[0]` (the 15 mg Berry Cherry tablet)
 *    until `/api/products` landed. Reported on the 25 mg Full Spectrum Mint
 *    Berry link from a backlink.
 *  • the catalogue (2026-12-21) — the bundled list still carries RETIRED
 *    products, so the related rail in every product page's HTML linked
 *    `mojito-15`, `fullspectrum-mint-15` and others, each one a redirect.
 *  • the reviews (2026-12-21) — loaded in an effect, so the HTML said "No
 *    reviews yet. Be the first." while the same page's JSON-LD carried the
 *    real rating. AI crawlers mostly don't run JavaScript; to them the store
 *    had no reviews.
 *
 * The layout resolves all three from the live database (it already read the
 * product and the rating, for metadata and JSON-LD) and passes them here, so the
 * first render, server and client, is the real page. The client still refreshes
 * from the API afterwards.
 *
 * ⚠️ `catalog` and `reviews` are null when the server read failed. Null means
 * "unknown — keep the old fallback", never "empty": seeding `[]` reviews from a
 * failed read would print "No reviews yet" on a product that has thirteen.
 */
interface ProductSeed {
  product: Product;
  catalog: Product[] | null;
  reviews: ProductReviews | null;
}

const ProductSeedContext = createContext<ProductSeed | null>(null);

export function ProductSeedProvider({ product, catalog = null, reviews = null, children }: {
  product: Product;
  catalog?: Product[] | null;
  reviews?: ProductReviews | null;
  children: React.ReactNode;
}) {
  return <ProductSeedContext.Provider value={{ product, catalog, reviews }}>{children}</ProductSeedContext.Provider>;
}

export function useProductSeed(): Product | null {
  return useContext(ProductSeedContext)?.product ?? null;
}

/** The live, active catalogue the server read for this request, or null. */
export function useCatalogSeed(): Product[] | null {
  return useContext(ProductSeedContext)?.catalog ?? null;
}

/** This product's approved reviews as the server read them, or null. */
export function useReviewsSeed(): ProductReviews | null {
  return useContext(ProductSeedContext)?.reviews ?? null;
}
