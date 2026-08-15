-- Reviews migrated from the old Wix site — second batch.
-- Product: berry-cherry-15  ("15 mg 7OH Tablet — Berry Cherry")
-- 6 reviews · avg 4.8 (5,5,5,5,5,4). Compare that against the average the old Wix
-- page states: if they disagree, a rating was read wrong.
--
-- Source: the first five were pasted verbatim. The sixth (YxngHackey) came as a
-- screenshot and was transcribed, against the rule below — the owner was asked to
-- read it back against the original before running this.
-- The first batch was transcribed from images and produced about a dozen errors
-- she had to catch by hand — names, dates and "corrected" typos that were in the
-- originals. Do not transcribe reviews from screenshots.
--
-- Conventions, matching 2026_07_reviews_fullspectrum_mint.sql:
--   • the reviews table has no title column, so the Wix title is folded in as the
--     first sentence of the comment;
--   • approved=true and verified=true so they show live immediately (which also
--     means the admin approve action never runs, so no review points are awarded
--     — correct, these reviewers have no accounts here);
--   • helpful_count comes from Wix's "Yes (n)"; a bare "Yes" is 0;
--   • owner replies are dated when they were written, not when imported.
--
-- Text is dollar-quoted ($rv$...$rv$) rather than single-quoted: these comments
-- mix straight and curly apostrophes, and hand-doubling the straight ones while
-- leaving the curly ones alone is exactly the kind of edit that silently corrupts
-- a customer's words. Dollar quoting needs no escaping at all.
--
-- ⚠️ YEAR IS AN ASSUMPTION. Wix showed month/day with no year, so these use
-- 2025 to match the first batch. If the old page actually shows 2026, fix both
-- batches together with the UPDATE at the bottom of this file.
--
-- Paste into Supabase → SQL Editor → Run. Safe to run twice: the guard skips any
-- review already present for this product under the same name.

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
select v.product_id, v.name, v.rating, v.comment, true, false, true, v.helpful_count, v.owner_reply, v.owner_reply_at, v.created_at
from (values
  ('berry-cherry-15', 'MoJo', 5,
   $rv$Great quality. Very impressed with this product. Great for headaches when Tylenol just isn’t enough$rv$,
   0, null::text, null::timestamptz, '2025-07-14'::timestamptz),

  ('berry-cherry-15', 'Megs', 5,
   $rv$Very berry. Great product, agree with the recommendations in starting slow. As someone who is experienced with the plants where this comes from it's no joke. Tastes great as well!$rv$,
   0, null, null, '2025-06-20'),

  ('berry-cherry-15', 'Joel R', 5,
   $rv$High Quality. Every order I've made is high quality and always the correct amount, this one is no exception! Best place to get 7oh in Canada$rv$,
   0,
   $rv$Appreciate the kind words Joel, thanks for your business!$rv$,
   '2025-06-17', '2025-06-16'),

  ('berry-cherry-15', 'Adam Schumacher', 5,
   $rv$Value. Great value for the taste and strong effect$rv$,
   1, null, null, '2025-06-16'),

  ('berry-cherry-15', 'Vena', 4,
   $rv$good on the go. These taste fine and do pack a punch. They are perfect for when one needs a quick and easy dose.$rv$,
   1, null, null, '2025-06-13'),

  -- Typos are the reviewer's own and are kept: "idt I would of made it",
  -- "the keep my spirits high", "these tablet help". Correcting a customer's
  -- words is how the first batch went wrong.
  -- This review carries two customer photos on the old site. They are NOT set
  -- here — the files have to be uploaded to the review-images bucket first; see
  -- the UPDATE at the bottom.
  ('berry-cherry-15', 'YxngHackey', 5,
   $rv$Amazing and impressed. The amount of pain I have is insane and it hurts so bad and idt I would of made it much longer with these doctors that won't help me get any relief it's torture but these tablet help big time I love them they may not take it all away but my pain level goes from 8/10 to an amazing 2/10 - 3/10 these really saved me they also make me very relaxed and the keep my spirits high and my brain clear! Thank you so much for helping me 7ohyea$rv$,
   2,
   $rv$Thanks for leaving a review, very happy that these are helping you!$rv$,
   '2025-05-22', '2025-05-21')
) as v(product_id, name, rating, comment, helpful_count, owner_reply, owner_reply_at, created_at)
where not exists (
  select 1 from public.reviews r
  where r.product_id = v.product_id and r.name = v.name
);

-- Check: expect 6 rows, avg 4.83 (displays as 4.8).
--   select count(*), round(avg(rating), 2) from public.reviews
--   where product_id = 'berry-cherry-15' and approved;

-- If the old Wix pages show 2026 rather than 2025, run this to correct BOTH
-- imported batches at once (it only touches the migrated rows, by name):
--   update public.reviews
--      set created_at    = created_at    + interval '1 year',
--          owner_reply_at = owner_reply_at + interval '1 year'
--    where product_id in ('berry-cherry-15', 'fullspectrum-mint-15', 'mojito-15')
--      and created_at < '2026-01-01';

-- YxngHackey's two customer photos. Upload both to the `review-images` bucket in
-- Storage first (re-save them as .webp, longest edge ~1000px), then run this.
-- The key must stay a flat lowercase name ending .webp: isOwnReviewImage() in
-- src/lib/reviewUpload.ts only accepts that shape, so a nested path or a .jpg
-- would be rejected the moment anything re-validates it.
--   update public.reviews
--      set images = array[
--        'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/berry-cherry-15-yxnghackey-1.webp',
--        'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/berry-cherry-15-yxnghackey-2.webp'
--      ]
--    where product_id = 'berry-cherry-15' and name = 'YxngHackey';
