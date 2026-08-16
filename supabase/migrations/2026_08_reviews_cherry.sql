-- Reviews migrated from the old Wix site — Cherry.
-- Product: cherry-30  ("30 mg MGM-15 Tablet — Cherry")
-- 5 reviews · all 5★ → avg 5.00. The newest batch on the site: four of the five
-- are from the last week.
--
-- Dates: "2 days ago" / "3 days ago" / "6 days ago" against a 2026-08-16 scrape
-- give 2026-08-14, 2026-08-13 and 2026-08-10. See 2026_08_reviews_mojito.sql.
--
-- Guard is on (product_id, name, created_at) — the three-column form, for the
-- reason set out in 2026_08_reviews_lime.sql. Safe to run twice.
--
-- Conventions as before: title folded in as the first sentence, approved and
-- verified true, helpful_count from "Yes (n)", owner reply dated when written,
-- text dollar-quoted and unaltered. "Show Less" on the Wix page is its own UI
-- control and is not part of Bill Nye's review.

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
select v.product_id, v.name, v.rating, v.comment, true, false, true, v.helpful_count, v.owner_reply, v.owner_reply_at, v.created_at
from (values
  ('cherry-30', 'John', 5,
   $rv$You guys are doing gods work. I appreciate how consistent you mail out your products. And even more appreciate the complete open honesty of the risks involved with these substances. There seems to be someone with some dignity behind this website. And for that, thank you!! Friend$rv$,
   0, null::text, null::timestamptz, '2026-08-14'::timestamptz),

  -- Three paragraphs, kept as three. This is the most detailed adverse-effect
  -- report on the site — see the note in the commit and CLAUDE.md.
  ('cherry-30', 'Bill Nye', 5,
   $rv$First time trying MGM-15. Haven’t took 7-OH in a while so I have zero tolerance.
I ordered some 7-OH along with MGM-15. Just took 7.5mg 7-OH with 7.5mg MGM-15. Should have took em separately or a lower dose of both because now I’m a bit nauseated just lying down on the couch. If I only took 7.5mg 7-OH I’d have completed my workout already.
MGM-15 is a full agonist so I feel the respiratory depression and nausea like when I tried dillies. Everyone reacts different, some don’t get nausea easily. Just always start low$rv$,
   0, null, null, '2026-08-14'),

  ('cherry-30', 'Euphoric Momma', 5,
   $rv$Absolutely what I was hoping for! I am completely impressed with the quality of the MGM tabs. These tabs are basically like taking an opioid, the pain relief is unbeatable, the energy and happy mood is simply perfect. I would highly recommend to anyone suffering from chronic pain. Wait to go guys, amazing product!$rv$,
   1, null, null, '2026-08-13'),

  ('cherry-30', 'Samuel Boileau', 5,
   $rv$Very good! Like the effect of these. Very much Iike these they are great! Im new to mgm-15 makes me hope they come out with mgm-15 powder as well would be very popular forsure be a go to for me that’s forsure!$rv$,
   1, null, null, '2026-08-10'),

  -- Carries two customer photos; see the UPDATE at the bottom.
  ('cherry-30', 'Trav', 5,
   $rv$Solid tabs. Took 1 30 and I’m feeling great while writing this. Thanks to the folks at 7ohyeah. Will be ordering again$rv$,
   2, $rv$Thanks for taking the time to leave a review Trav!$rv$, '2026-08-06', '2026-08-05')
) as v(product_id, name, rating, comment, helpful_count, owner_reply, owner_reply_at, created_at)
where not exists (
  select 1 from public.reviews r
  where r.product_id = v.product_id
    and r.name = v.name
    and r.created_at = v.created_at
);

-- Check: expect 5 rows, avg 5.00.
--   select count(*), round(avg(rating), 2) from public.reviews
--   where product_id = 'cherry-30' and approved;

-- Trav's two photos. Upload to `review-images` first. No hyphens in the
-- filenames, on purpose — see 2026_08_review_image_url_repair.sql.
--   update public.reviews set images = array[
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/cherry30trav1.webp',
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/cherry30trav2.webp'
--   ] where product_id = 'cherry-30' and name = 'Trav';
