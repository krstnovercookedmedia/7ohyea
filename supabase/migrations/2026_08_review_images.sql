-- Customer photos on reviews.
--
-- text[] rather than a child table: the cap is three, they are only ever read
-- and written with their review, and nothing queries an image on its own. A
-- join table would buy ordering and per-image metadata that nothing needs.
--
-- NOT NULL DEFAULT '{}' so every read can treat it as an array without a null
-- check — a null here would reach the product page as `.map of null`, and that
-- page is one big client component where a throw in any section blanks the whole
-- thing rather than just the reviews.
alter table public.reviews
  add column if not exists images text[] not null default '{}';

comment on column public.reviews.images is
  'Public URLs of customer photos, in the review-images bucket. Validated on
   insert by sanitizeReviewImages() — anything not issued by our own upload
   endpoint is dropped, so this column never holds a third-party URL.';

-- APPLIED to the live database 2026-08-15, verified against information_schema:
-- images | ARRAY | NO | '{}'::text[]. Storage bucket `review-images` is created lazily by
-- /api/reviews/upload on first use, the same way `product-images` is — buckets
-- are not part of the SQL schema, and a migration that must be applied by hand
-- is one more thing that can silently not happen.
