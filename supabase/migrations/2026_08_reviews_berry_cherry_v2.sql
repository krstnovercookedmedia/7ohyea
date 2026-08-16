-- Berry Cherry, the rest of them.
-- Product: berry-cherry-15  ("15 mg 7OH Tablet — Berry Cherry")
--
-- The first Berry Cherry file imported 6 reviews from what had been pasted at the
-- time. The full Wix listing has 11 — the page paginates, and the first paste was
-- the first page. These are the other 5: Gruau, Anonymous, JH Avy, Funky Frugal
-- Mom and Riv. Nothing here overlaps the earlier file, and the guard would skip
-- it if it did.
--
-- Conventions, matching the earlier batches:
--   • the reviews table has no title column, so the Wix title is folded in as the
--     first sentence of the comment;
--   • approved=true and verified=true so they show live immediately;
--   • helpful_count comes from Wix's "Yes (n)"; a bare "Yes" is 0;
--   • owner replies are dated when they were written, not when imported;
--   • dates are 2026 — Wix omits the year for the current one. See
--     2026_08_reviews_mojito.sql for how that was established.
--
-- Text is dollar-quoted ($rv$...$rv$): these mix straight and curly apostrophes
-- and one carries an emoji. Nothing is escaped and nothing is corrected — the
-- reviewers' own spacing and punctuation stay as they wrote them.
--
-- Safe to run twice: the guard skips any review already present for this product
-- under the same name.

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
select v.product_id, v.name, v.rating, v.comment, true, false, true, v.helpful_count, v.owner_reply, v.owner_reply_at, v.created_at
from (values
  ('berry-cherry-15', 'Gruau', 4,
   $rv$Great, barely no bitterness. Great for beginners and they taste amazing. Good price too$rv$,
   0, null::text, null::timestamptz, '2026-06-12'::timestamptz),

  -- "Anonymous" is the name Wix displayed, so it is the name stored. Note the
  -- dedup guard keys on (product_id, name): a second anonymous review on this
  -- product would be skipped as a duplicate rather than inserted. Give the next
  -- one a distinct name if that happens.
  ('berry-cherry-15', 'Anonymous', 5,
   $rv$Really helps. Very effective pain management and very good quality and service$rv$,
   0, null, null, '2026-06-10'),

  ('berry-cherry-15', 'JH Avy', 5,
   $rv$Nice for a first time. First time trying 7OH, got 10 of these. had 1 and a half, and man was it nice. Relaxed, skin numbed, solid body buzz, no anxiety and pain in joints gone. Sensational stuff. Next time I'll be grabbing the 30's. Great Canadian source.$rv$,
   5, null, null, '2026-05-16'),

  -- ⚠️ This one contains a link to the reviewer's own blog. It is kept because it
  -- is her sentence and the review is genuine, and it is harmless where it lands:
  -- review bodies render as plain text (no linkify, no dangerouslySetInnerHTML),
  -- so it is not a clickable outbound link and passes no ranking signal. If it
  -- should go, trim from "feel free to check it out here:" onward — do not
  -- rewrite the rest.
  -- Carries one customer photo; see the UPDATE at the bottom.
  ('berry-cherry-15', 'Funky Frugal Mom', 5,
   $rv$Great Product. I love these so much it’s like a boost of energy and warm fuzzy feeling throughout the day. I have tried every other brand and have written my comparison on my blog, feel free to check it out here: https://www.funkyfrugalmommy.com/2025/12/what-is-kratom-and-does-it-work.html?m=1$rv$,
   5, null, null, '2026-04-28'),

  -- Three paragraphs, kept as three: the blank lines are real newlines in the
  -- text and both review views now render with white-space: pre-wrap. "Show Less"
  -- on the Wix page is its own UI control, not part of the review, so it is not
  -- here. The space before the comma in "post workout ," is the reviewer's.
  -- Carries one customer photo; see the UPDATE at the bottom.
  ('berry-cherry-15', 'Riv', 5,
   $rv$Good stuff as always. Ordered from you a couple times now and so far so good. Only source I currently know and I’m not disappointed. These 93% tablets are HQ and taste great.

This stuff is so good for waking up in the morning (mood and energy boost), nice to take with friends, working out, post workout , makes cardio effortless, pain.. It’s a life enhancer but try not to take it everyday like I do. Sometimes I get super irritable on it

I stash em into an empty vitamin bottle 💯 Keep some in my wallet as well.$rv$,
   3,
   $rv$Thanks for taking the time to write a review! Appreciate your business and glad you're enjoying the product$rv$,
   '2026-04-25', '2026-04-24')
) as v(product_id, name, rating, comment, helpful_count, owner_reply, owner_reply_at, created_at)
where not exists (
  select 1 from public.reviews r
  where r.product_id = v.product_id and r.name = v.name
);

-- Check: expect 11 rows, avg 4.82 (5,5,5,5,4,5,4,5,5,5,5 = 53 / 11).
--   select count(*), round(avg(rating), 2) from public.reviews
--   where product_id = 'berry-cherry-15' and approved;

-- Duplicate check across the whole table — should return no rows.
--   select product_id, name, count(*) from public.reviews
--   group by product_id, name having count(*) > 1;

-- The two customer photos on this batch. Upload both to the `review-images`
-- bucket first (already converted to .webp). The key must stay a flat lowercase
-- name ending .webp — isOwnReviewImage() in src/lib/reviewUpload.ts accepts
-- nothing else, so a nested path or a .jpg is rejected on any re-validation.
--   update public.reviews set images = array[
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/berry-cherry-15-funkyfrugalmom-1.webp'
--   ] where product_id = 'berry-cherry-15' and name = 'Funky Frugal Mom';
--
--   update public.reviews set images = array[
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/berry-cherry-15-riv-1.webp'
--   ] where product_id = 'berry-cherry-15' and name = 'Riv';
