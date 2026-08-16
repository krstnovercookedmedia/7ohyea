-- Reviews migrated from the old Wix site — Blue Raspberry.
-- Product: blue-razz-30  ("30 mg 7OH Tablet — Blue Raspberry")
-- 13 reviews · twelve 5★ and one 4★ → avg 4.92.
--
-- Source: pasted verbatim from the Wix page on 2026-08-16, not transcribed from
-- a screenshot. Two reviewers' photos came as images and are attached at the
-- bottom, after the files are in the bucket.
--
-- Conventions, matching the earlier batches:
--   • the reviews table has no title column, so the Wix title is folded in as the
--     first sentence of the comment;
--   • approved=true and verified=true so they show live immediately;
--   • helpful_count comes from Wix's "Yes (n)"; a bare "Yes" is 0;
--   • owner replies are dated when they were written, not when imported;
--   • dates are 2026 — Wix omits the year for the current one. "Say" was shown
--     as "2 days ago" against a 2026-08-16 scrape, which is 2026-08-14 and dates
--     the batch. See 2026_08_reviews_mojito.sql for the full reasoning.
--
-- NAMES THAT REPEAT ACROSS PRODUCTS ARE FINE. Adam Schumacher and Tom already
-- have reviews on other products, and "Funkyfrugalmom" here is the same person
-- as "Funky Frugal Mom" on berry-cherry-15 under a differently-spaced display
-- name. The dedup guard keys on (product_id, name), so none of them collide —
-- and each name is stored exactly as Wix showed it on THIS page rather than
-- normalised, since the display name is the reviewer's, not ours to tidy.
--
-- Typos and odd spellings throughout are the reviewers' own and are kept:
-- "Definately", "wan't", "buisness", "Im", "70hyea" with a zero, "sh*t"
-- self-censored. Correcting a customer's words is how the first batch went
-- wrong. "30mg blue rasp" really is a reviewer's display name.
--
-- Text is dollar-quoted ($rv$...$rv$): these mix straight and curly apostrophes,
-- two emoji, and one review quotes itself with double quotes. Nothing needs
-- escaping inside dollar quotes.
--
-- Safe to run twice: the guard skips any review already present for this product
-- under the same name.

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
select v.product_id, v.name, v.rating, v.comment, true, false, true, v.helpful_count, v.owner_reply, v.owner_reply_at, v.created_at
from (values
  ('blue-razz-30', 'Say', 5,
   $rv$Crazy fast shipping. I've tried alot of different tabs on this site and these are the best by far. I still cant get over how fast this sh*t gets across the country with puraltor. It shows up to my door in Ontario in like 18 hours everytime never once had an issue .$rv$,
   0, null::text, null::timestamptz, '2026-08-14'::timestamptz),

  ('blue-razz-30', 'Nolan', 5,
   $rv$A+++. Normally I’m pretty apprehensive with trying new vendors but, I’m so glad i did!!! Amazing product and amazing customer service!! Big thanks to the 7ohyea team!$rv$,
   0,
   $rv$Thanks for giving us a try! Glad to hear we did not disappoint$rv$,
   '2026-08-06', '2026-07-30'),

  ('blue-razz-30', 'Ryan', 5,
   $rv$Worth it. Def worth the price quick and discreet shipping too flavour wasnt the greatest just kinda sweet with slightly bitterness but over all effects were what was expected$rv$,
   0, null, null, '2026-07-17'),

  ('blue-razz-30', 'Shaun', 5,
   $rv$Amazing product/service. The customer service, quality and shipping times have beat all other vendors! Will be returning!$rv$,
   1,
   $rv$Big thanks for the nice review, appreciate your business Shaun!$rv$,
   '2026-07-24', '2026-07-15'),

  ('blue-razz-30', 'Lewis', 5,
   $rv$Lab Reviews are great. Can’t beat the customer service and products offered for testing!$rv$,
   0, null, null, '2026-07-15'),

  -- The reviewer's display name really is "30mg blue rasp".
  ('blue-razz-30', '30mg blue rasp', 5,
   $rv$Great product. Definately will buy again$rv$,
   0,
   $rv$Thanks for leaving a review! Appreciate your business$rv$,
   '2026-07-04', '2026-07-03'),

  ('blue-razz-30', 'Kayla R.', 5,
   $rv$Great product. I was ordering from another site previously, but decided to try 7ohyea. I suffer from chronic regional pain syndrome and chronic neuropathy after a failed spine surgery, and these provide the prefect relief needed. The owner/staff are very responsive, and helpful! The product is superb and the pricing is amazing. The taste isnt that bad at all honestly 🤣 . Highly recommended, and I will be a returning customer.$rv$,
   2,
   $rv$Appreciate the review and thanks for trying us out!$rv$,
   '2026-07-03', '2026-07-03'),

  -- Two paragraphs on the Wix page; kept as two. Both review views render with
  -- white-space: pre-wrap, so the break survives.
  ('blue-razz-30', 'J man', 5,
   $rv$Solid vendor. Placed my first order, it’s always nervous when you trying a new vendor but sometimes
U have to take risk in life. Got my pack in 5 business days. Got everything I ordered cant wait to use these in my “science experiments” thx 70hyea !!$rv$,
   1,
   $rv$Thanks for taking the time to leave a review, much appreciated!$rv$,
   '2026-06-28', '2026-06-20'),

  ('blue-razz-30', 'Adam Schumacher', 5,
   $rv$Great value. Taste well and work well 😀$rv$,
   1, null, null, '2026-06-16'),

  -- The only review here that isn't 5★, and the only actionable one: it asks for
  -- strength markings on the tablets. Carries two customer photos; see the
  -- UPDATE at the bottom.
  ('blue-razz-30', 'Absternak', 4,
   $rv$Legit and safe but lacking identification information. There is a major lack of info about 7OH site legitimacy in Canada which was worrisome as you don't know what you're getting or even if you're going to get it - the most info was about this site so I went for it. Thankfully, I can say that it is safe (which is most important), the shipping was extremely fast, customer service was excellent and the product is good. The only negative is the complete lack of any identification information - not even the strength. Rectify that -> 5/5!$rv$,
   2, null, null, '2026-06-06'),

  ('blue-razz-30', 'Logie', 5,
   $rv$Balance. The perfect balance. I cannot say anymore than that. Top quality top feels.$rv$,
   0,
   $rv$Thanks for your review! Glad you're liking them$rv$,
   '2026-04-30', '2026-04-29'),

  -- Same person as "Funky Frugal Mom" on berry-cherry-15, spelled as Wix showed
  -- it on this page. Carries one customer photo; see the UPDATE at the bottom.
  ('blue-razz-30', 'Funkyfrugalmom', 5,
   $rv$All The Fuzzy Feels. I love how these tabs give the kick in looking for in the day followed by the pain relief I need at night. I am so happy to have found an affordable supplier. The taste isn’t bad at all but I only split them in half and take with water as they are still gonna taste like you expect regardless. Quality is awesome and I would highly recommend.$rv$,
   0,
   $rv$Really appreciate you taking the time to leave a review! Glad you are happy with the product and thanks for your business :)$rv$,
   '2026-04-28', '2026-04-28'),

  ('blue-razz-30', 'Tom', 5,
   $rv$Best 7oh seller in the Country. Don't wan't to sound corny or anything, but I know quite a bit about "7oh" products in general, in extraction/transformation/distribution, you name it and Im telling y'all, you will not get a better bang for your buck anywhere else(don't try to tell me "yes when i buy 2000 tabs for this unknown site i get em for 1 a pop", I know that. 10/10 Listing, products and 11/10 for the service, that's how you make lasting buisness. Hope you stay for a long time bro.$rv$,
   8,
   $rv$Thanks Tom, really appreciate you taking the time to leave a review. Glad you're enjoying the product!$rv$,
   '2026-03-12', '2026-03-11')
) as v(product_id, name, rating, comment, helpful_count, owner_reply, owner_reply_at, created_at)
where not exists (
  select 1 from public.reviews r
  where r.product_id = v.product_id and r.name = v.name
);

-- Check: expect 13 rows, avg 4.92.
--   select count(*), round(avg(rating), 2) from public.reviews
--   where product_id = 'blue-razz-30' and approved;

-- The three customer photos. Upload to the `review-images` bucket first.
--
-- ⚠️ These filenames deliberately contain NO hyphens. The berry-cherry batch was
-- uploaded as berry-cherry-15-riv-1.webp and reached Storage as
-- berrycherry15riv1.webp — something on the way in stripped them, and every URL
-- 404'd until the names were reconciled. A name with no hyphens cannot be
-- mangled that way. They still satisfy isOwnReviewImage()
-- (^[a-z0-9][a-z0-9-]*\.webp$) in src/lib/reviewUpload.ts.
--
--   update public.reviews set images = array[
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/bluerazz30absternak1.webp',
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/bluerazz30absternak2.webp'
--   ] where product_id = 'blue-razz-30' and name = 'Absternak';
--
--   update public.reviews set images = array[
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/bluerazz30funkyfrugalmom1.webp'
--   ] where product_id = 'blue-razz-30' and name = 'Funkyfrugalmom';
--
-- Then confirm every URL names a file that exists:
--   select r.name, split_part(u, '/review-images/', 2) as file,
--          exists (select 1 from storage.objects o
--                  where o.bucket_id = 'review-images'
--                    and o.name = split_part(u, '/review-images/', 2)) as file_exists
--     from public.reviews r, unnest(r.images) as u
--    order by file_exists, r.name;
