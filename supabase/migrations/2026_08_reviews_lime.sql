-- Reviews migrated from the old Wix site — Lime.
-- Product: lime-30  ("30 mg 7OH Tablet — Lime")
-- 22 reviews · twenty 5★ and two 4★ → avg 4.91. The biggest batch, and the
-- oldest: it reaches back to 2025-10-28.
--
-- 🟢 THIS BATCH CONFIRMS THE YEAR RULE, which the earlier ones had to infer.
-- Wix prints the year once a review is from a previous year — "Dec 17, 2025",
-- "Nov 08, 2025" — and omits it for the current one. Every bare "Mar 04" here is
-- 2026 and every dated one is 2025, on the same page, which is the direct
-- evidence the first two batches lacked. The correction applied in
-- 2026_08_reviews_mojito.sql was right.
--
-- ⚠️ THE DEDUP GUARD IS ON (product_id, name, created_at) HERE, not
-- (product_id, name) like every earlier file. PJ reviewed this product twice,
-- 2026-03-03 and 2026-01-07, and a person can legitimately do that.
--
-- On a clean database both guards insert all 22: NOT EXISTS is evaluated against
-- the table as it stood when the statement began, so two PJ rows in the same
-- INSERT do not see each other. The two-column guard fails once a row for that
-- name is already present — seed just PJ's January review and re-run, and it
-- reports INSERT 0 20, skipping BOTH PJ rows and losing the March one. The
-- three-column guard reports INSERT 0 21 and fills in exactly the missing row.
-- Measured, not assumed; the first version of this comment claimed the failure
-- happened on the clean run, and testing it showed otherwise.
--
-- Use the three-column form for any future import.
--
-- ⚠️ Michelle (2025-11-08) has NO "Verified" badge on Wix — she wrote it after
-- ordering and before delivery ("Will update with quality... once I receive").
-- Stored verified=false. Every other row here is verified. Do not blanket-set
-- this column: the badge is a claim about a real purchase.
--
-- Conventions, matching the earlier batches: the Wix title is folded in as the
-- first sentence; approved=true so they show immediately; helpful_count from
-- "Yes (n)" with a bare "Yes" as 0; owner replies dated when written.
--
-- Text is dollar-quoted and unaltered. Typos, French accents ("goûtent",
-- "médecine"), "ans" for "and", "Handsdown", and the emoji are the reviewers'
-- own. Two reviews are two paragraphs and keep the break — both views render
-- with white-space: pre-wrap.
--
-- Safe to run twice.

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
select v.product_id, v.name, v.rating, v.comment, true, false, v.verified, v.helpful_count, v.owner_reply, v.owner_reply_at, v.created_at
from (values
  ('lime-30', 'Adam Schumacher', 5,
   $rv$Flavour. Amazing flavour$rv$,
   true, 1, null::text, null::timestamptz, '2026-06-16'::timestamptz),

  ('lime-30', 'Izak', 5,
   $rv$Very solid. These are good quality they taste quite good to not too bitter, and is for sure real 7oh I’m quite happy with the cost and quality.$rv$,
   true, 2, null, null, '2026-04-09'),

  ('lime-30', 'luc lavoie', 5,
   $rv$the best place. i try to find something to improve at this website.i find nothing.Best place if you want the best costomer service possible.I do not need another place to furfill my need.Thanks$rv$,
   true, 3, $rv$Thanks Luc! Appreciate your business$rv$, '2026-03-07', '2026-03-07'),

  ('lime-30', 'M.L.', 5,
   $rv$The best. Great product, extremely quick and easy to deal with. Thank you as always!$rv$,
   true, 3, $rv$Thanks for your business!$rv$, '2026-03-07', '2026-03-04'),

  -- PJ, first of two. See the guard note at the top.
  ('lime-30', 'PJ', 5,
   $rv$Customer review. This is a real review, no BS
I Have a lot of pain from doing my job and this product works. The customer service is very good and highly recommend 7OHyea!$rv$,
   true, 3, $rv$Thanks PJ, appreciate all your business!$rv$, '2026-03-07', '2026-03-03'),

  ('lime-30', 'Void', 5,
   $rv$quality product. Great tabs! I've only ordered a few times but i think these will be my go to tabs. Still have a few other tabs to try so maybe that will change but you really can't go wrong ordering these. price, quality and effects of the tabs are all really good.$rv$,
   true, 3, null, null, '2026-02-18'),

  ('lime-30', 'Joel R', 5,
   $rv$Quality Product as Always. I've purchased from 7ohyea a few times and it's definitely the best place I've ordered from! Prices are fair, quality is amazing and they are super quick to ship the order (same day all 3 times I've ordered)! Looking forward to my next purchase, keep up the great work!$rv$,
   true, 2, $rv$Really appreciate the review and thanks for your business Joel :)$rv$, '2026-02-18', '2026-02-18'),

  ('lime-30', 'Js', 5,
   $rv$Best ones I've tried. These guys are great. Get my delivery across the country in less than 24 hours. Great service and awesome products$rv$,
   true, 1, $rv$Really appreciate your business and the review!$rv$, '2026-02-06', '2026-02-06'),

  ('lime-30', 'Tyler', 5,
   $rv$Great vendor. All of the products are consistent and top notch, and the customer service is exceptional - fast, attentive, and easy to get a hold of.$rv$,
   true, 1, $rv$Thanks for your business and the review Tyler!$rv$, '2026-02-06', '2026-02-03'),

  ('lime-30', 'Jesse D', 5,
   $rv$Top notch service and top notch supplier. Great product, great customer service, fast delivery no bullshit. Highly recommend$rv$,
   true, 1, $rv$Thanks for your feedback and business Jesse!$rv$, '2026-02-06', '2026-01-29'),

  -- PJ, second of two — the row the old guard would have dropped.
  ('lime-30', 'PJ', 5,
   $rv$7OHyea! First I will say that the customer service is awesome. They’re very helpful and knowledgeable. The product is good & clean, absolutely no issues or complaints. 👍👍$rv$,
   true, 2, $rv$Appreciate the review PJ, thanks for your business!$rv$, '2026-01-07', '2026-01-07'),

  ('lime-30', 'Rich', 5,
   $rv$Legit. Great product with excellent customer service. It arrived in just one day, and the reasonable price means I don’t have to spend a fortune buying from the U.S.$rv$,
   true, 4, $rv$Appreciate the review! Thanks for your business. Glad you don't have to buy from the US anymore$rv$, '2026-01-03', '2026-01-03'),

  ('lime-30', 'Big D', 5,
   $rv$Best 7 vendor in Canada. Handsdown the best supplier in Canada with the most responsive customer I've seen both for US ans CAN vendors.
Also taste isn't bad, actually better than other I've goûtent with actual flavor that tasted like médecine.$rv$,
   true, 3, $rv$Appreciate the review! Thanks for your business$rv$, '2026-01-03', '2026-01-02'),

  ('lime-30', 'Norrister R', 5,
   $rv$Excellent. High quality, fast shipping and exactly as described. Recommended.$rv$,
   true, 4, $rv$Appreciate the review! Thanks for your business$rv$, '2026-01-03', '2026-01-02'),

  ('lime-30', 'Brad', 5,
   $rv$Very warm. One of my favourite products so far, looking forward to more$rv$,
   true, 4, $rv$Appreciate the review Brad!$rv$, '2025-12-17', '2025-12-17'),

  ('lime-30', 'Jmath', 5,
   $rv$Good stuff. Great quality clean and well formed$rv$,
   true, 3, $rv$Thanks for your review! Much appreciated$rv$, '2025-11-27', '2025-11-27'),

  -- Carries one customer photo; see the UPDATE at the bottom. Also the most
  -- safety-relevant review on the site — see the note there.
  ('lime-30', 'Brent', 5,
   $rv$Very strong stuff. I ordered a couple 30mg tabs last week and they showed up fairly quick. Be very careful with these if you’re new or just trying it for the first time. I broke 1 30mg in half and took 15mg to start, and I’m confident that had I taken the whole thing I most likely would have overdosed. I weigh around 190lbs and I think 1/4 tab or around 5mg would be the ideal and safest place to start. I would actually recommend that they offer this product in a 5mg version. I will be buying more! Thanks$rv$,
   true, 6, null, null, '2025-11-19'),

  ('lime-30', 'Fernando ruiz', 4,
   $rv$Very good. This product is very good, it has strength and it doesn’t make you fell hangover after the stimulant effect , it’s very relaxing$rv$,
   true, 3, $rv$Thanks for the review Fernando!$rv$, '2025-11-13', '2025-11-13'),

  ('lime-30', 'Jesse James', 5,
   $rv$Top tier product and service. Great company, very reliable, responsive, respectful. Product is very good, potent, consistent. Highly recommended$rv$,
   true, 3, $rv$Thanks for the review Jesse! Happy to hear you're liking the new product$rv$, '2025-11-13', '2025-11-12'),

  ('lime-30', 'Tom', 5,
   $rv$Quick arrival. Great product. Order shipped Friday and arrived Monday morning. Discreet and quick! Top notch product to boot.$rv$,
   true, 4, $rv$Hey Tom, thanks for the review! Glad to hear you're happy with our new tablets$rv$, '2025-11-12', '2025-11-11'),

  -- NOT verified — written after ordering, before delivery.
  ('lime-30', 'Michelle', 5,
   $rv$So far so good. Just ordered, got a email verifying shipping , price was good. Will update with quality and how long the shipping takes once I receive ! Looking forward to having a Canadian vendor finally !!!$rv$,
   false, 5, null, null, '2025-11-08'),

  -- A real quality complaint, answered. Kept: /reviews says outright that we
  -- don't remove the critical ones, and the reply is the useful part.
  ('lime-30', 'DM', 4,
   $rv$Good 7oh product. Fast shipping! The tablets were good quality, nice minty taste. My only complaint is they felt like they are slightly under dosed, probably closer to 20mg in each tablet (I have experience dosing with pure 7oh powder). Overall satisfied with my order and happy to have a Canadian 7oh vendor.$rv$,
   true, 8, $rv$Hey Dane, appreciate the honest review. We are doing our best to provide accurately dosed tablets at the lowest prices. Try our current tablets, they are from a new supplier and are 3rd party lab tested for potency.$rv$, '2025-11-09', '2025-10-28')
) as v(product_id, name, rating, comment, verified, helpful_count, owner_reply, owner_reply_at, created_at)
where not exists (
  select 1 from public.reviews r
  where r.product_id = v.product_id
    and r.name = v.name
    and r.created_at = v.created_at
);

-- Check: expect 22 rows, avg 4.91, and PJ appearing twice.
--   select count(*), round(avg(rating), 2) from public.reviews
--   where product_id = 'lime-30' and approved;
--   select name, created_at::date from public.reviews
--   where product_id = 'lime-30' and name = 'PJ' order by created_at;

-- Brent's photo. Upload to `review-images` first. No hyphens in the filename, on
-- purpose — see 2026_08_review_image_url_repair.sql for what that avoids.
--   update public.reviews set images = array[
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/lime30brent1.webp'
--   ] where product_id = 'lime-30' and name = 'Brent';
