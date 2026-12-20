// Review shapes shared by `/api/reviews`, the server-side seed and the two
// client pages that render reviews (`product/[id]/page.tsx`, `reviews/page.tsx`).
//
// ⚠️ Import-free on purpose: both pages are client components, and this file
// is what lets them type the server seed without importing `reviewsServer.ts`
// (which pulls in the Supabase service client). Same split as
// `uploadKey.ts` / `upload.ts`.

/** One approved review on a product page, normalised whether or not the
 *  verified / helpful / owner-reply columns are migrated. */
export interface ProductReview {
  id: string;
  name: string;
  role?: string;
  rating: number;
  comment: string;
  created_at: string;
  verified?: boolean;
  helpful_count?: number;
  images?: string[];
  owner_reply?: string | null;
  owner_reply_at?: string | null;
}

/** What `/api/reviews?product_id=` answers, and what the product page renders. */
export interface ProductReviews {
  reviews: ProductReview[];
  count: number;
  avg: number;
  dist: { star: number; count: number }[];
}

/** One approved review on `/reviews`, which spans every product. */
export interface StoreReview {
  id: string;
  product_id: string;
  name: string;
  role?: string | null;
  rating: number;
  comment: string;
  created_at: string;
  verified?: boolean | null;
  helpful_count?: number | null;
  owner_reply?: string | null;
  owner_reply_at?: string | null;
  images?: string[] | null;
}
