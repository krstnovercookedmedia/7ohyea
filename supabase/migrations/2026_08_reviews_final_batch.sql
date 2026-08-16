-- Reviews migrated from the old Wix site — final batch.
-- Products: strawberry-lime-30 (3 · 5.00), fruit-punch-50 (9 · 4.89),
--           wild-berry-50 (2 · 3.50), lemon-mit-100 (4 · 5.00)
-- 18 reviews. Ice Berry, Orange and Spearmint were checked and have none, so
-- this completes the import: 76 reviews across ten products.
--
-- Guard is (product_id, name, created_at) — the three-column form; see
-- 2026_08_reviews_lime.sql for why. Safe to run twice.
--
-- Conventions as before: the Wix title is folded in as the first sentence,
-- approved=true, helpful_count from "Yes (n)" with a bare "Yes" as 0, owner
-- replies dated when written, text dollar-quoted and unaltered. Typos are the
-- reviewers' own ("lt's be honest", "unlfavored", "anxous", "buisness",
-- "preferd"). "Show Less" is Wix's own control and is not part of any review.
--
-- ⚠️ `verified` IS PER ROW. Michele and DJ on fruit-punch-50 and Noah on
-- lemon-mit-100 carry no Verified badge on Wix. The badge is a claim about a
-- real purchase, so it is not blanket-set.
--
-- Dates: bare "Feb 09" is 2026; "Nov 20, 2025" carries its year because it is a
-- previous one. Wild Berry's two are relative — "2 days ago" and "4 days ago"
-- against a 2026-08-16 scrape, so 2026-08-14 and 2026-08-12, both replies on
-- 2026-08-14. Thad's photo settles the rule from the inside: the camera burned
-- "2026-06-08 16:29" into the frame and his review is dated "Jun 09", no year.
--
-- ⚠️ wild-berry-50 lands on 3.50 stars. It has exactly two reviews and one of
-- them is 2★ with the owner's reply attached. That is what the product page and
-- the shop grid will show. Kept as written — /reviews states we don't remove
-- critical reviews, and removing this one would make that line false.

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
select v.product_id, v.name, v.rating, v.comment, true, false, v.verified, v.helpful_count, v.owner_reply, v.owner_reply_at, v.created_at
from (values

  -- ── Strawberry Lime ──────────────────────────────────────────────────────
  ('strawberry-lime-30', 'John', 5,
   $rv$Enjoyable. Enjoyable but easy does it$rv$,
   true, 0, null::text, null::timestamptz, '2026-07-04'::timestamptz),

  ('strawberry-lime-30', 'Adam Schumacher', 5,
   $rv$Amazing. This flavor basically hides all the bitterness of the 7oh if that's something that bothers you than this is perfect$rv$,
   true, 1, null, null, '2026-06-18'),

  -- The one place the fold-the-title rule is skipped: the body already opens
  -- with the title word for word, so folding would stutter it. Her text is
  -- unchanged; only the duplicate is not added.
  ('strawberry-lime-30', 'Xnllla', 5,
   $rv$By far my favourite 7oh product, perfect flavour and effect balance. Tablets are sweet with a secondary tang to it. I find, products from 83% powder produce longest lasting effect compared to other powders. Peak effect within 30 minutes, lasts for 2-3 hours, and then slowly fades but still provides a lingering receptors coverage for the last 3 hours. Absolutely a rebuy.

No other seller can match 7ohyea's prices. Top notch quality. Consistently great products. The seller is extremely responsive$rv$,
   true, 2, null, null, '2026-05-14'),

  -- ── Fruit Punch ──────────────────────────────────────────────────────────
  ('fruit-punch-50', 'A-a-ron', 5,
   $rv$Keep up the good work. I have tried tablets from a few different manufacturers, and this is by far my favourite. The quality is consistent time after time and they taste great along with the reliable strength.
The quick shipping and fast response to email is a bonus on a great product.$rv$,
   true, 1, $rv$Thanks for taking the time to leave a review, really appreciate your business!$rv$, '2026-06-28', '2026-06-03'),

  ('fruit-punch-50', 'G.B', 5,
   $rv$Great and legit. I was scared first to buy im an anxous person but then i caved in and boy i dont regret it these taste really good no bitterness whatsoever which most buisness in 7oh world do and great price if only it could go down i bit it would be my preferd site$rv$,
   true, 2, $rv$Glad to hear you're liking them! Thanks for shopping with us$rv$, '2026-04-10', '2026-04-10'),

  ('fruit-punch-50', 'Lo De Marco', 4,
   $rv$Great potency - made me a bit dizzy the morn after. As a daily (heavy, lt's be honest) user of K leaf i was curious about this and used only maybe a tenth of a tablet at a time, to a max of a third of a tablet over a few hours. Effects were good, worthwhile, and only drawback was compared to leaf i def felt a little dizzy and weird the next day. As we all know, these botanicals are not without their dangers and i am all ears to people who have weaned off of them (or opiates proper) - harm reduction is what it is!$rv$,
   true, 6, null, null, '2026-02-28'),

  ('fruit-punch-50', 'Steve', 5,
   $rv$The Real Deal. I’ve ordered from 7ohyeah multiple times now. Each time the orders have been correct, the product is excellent quality, and with Express shipping it arrives the next day for me. Canadian prices are high everywhere, but 7ohyea is the least expensive option that I’ve found, and the quality is better than the more expensive vendors out there right now. I’m very happy with my experience with 7ohyea, and I will definitely order again!$rv$,
   true, 4, $rv$Thank you for your business and feedback Steve!$rv$, '2026-02-12', '2026-02-11'),

  ('fruit-punch-50', 'Fernando', 5,
   $rv$Good. I have to say this is good 7, high potency and it last for long time , good to have a better sleep too , I would recommend this product a 100%$rv$,
   true, 1, $rv$Glad you're liking it, thanks for your business!$rv$, '2026-02-12', '2026-02-09'),

  ('fruit-punch-50', 'Sam', 5,
   $rv$Good Stuff. Taste is not as good as the 30s but great product overall. Fantastic service, by far the most responsive vendor I've dealt with in the US and Canada.$rv$,
   true, 3, null, null, '2026-01-17'),

  ('fruit-punch-50', 'L ketterer', 5,
   $rv$50 mg tabs. These tabs smacked all of them have so far . Besides the unlfavored 30s . They were still ok$rv$,
   true, 3, null, null, '2026-01-11'),

  -- No Verified badge on Wix.
  ('fruit-punch-50', 'Michele', 5,
   $rv$Great! Super product, amazing service all around. You’ve earned a loyal customer. Thank you, 7OHyea!$rv$,
   false, 2, $rv$Thanks Michele! We appreciate your support$rv$, '2025-11-20', '2025-11-20'),

  -- No Verified badge on Wix.
  ('fruit-punch-50', 'DJ', 5,
   $rv$Great product, great company. 10/10 product, very consistent, and effective. Very reliable, responsive company. Highly recommended$rv$,
   false, 6, $rv$Appreciate the review DJ!$rv$, '2025-11-13', '2025-11-13'),

  -- ── Wild Berry ───────────────────────────────────────────────────────────
  ('wild-berry-50', 'Say', 2,
   $rv$Feel like 30's. These are weak I bought them so I could get 2 doses outta every tab but I end up eating the 2nd half 30 minutes later cuz they aren't doing much. They feel like 30's straight up. The shipping is crazy quick ill give u that but no chance id get these again 💯$rv$,
   true, 0,
   $rv$Hmmm that's odd, these are made with 7oh powder from the same supplier as the 30mg tabs you get from us and they are dosed correctly. No other complaints on these so far. Sounds like maybe a tolerance issue or something, no idea. Maybe you respond differently to the new batch of powder$rv$,
   '2026-08-14', '2026-08-14'),

  ('wild-berry-50', 'Patrick Bateman', 5,
   $rv$Excellent quality and Effects. I really enjoyed this guys products. Everything is dosed properly, wide variety of flavors. and insanely fast shipping, I'm talking not even a full 24 hours had passed and I received the package. Thank you guys$rv$,
   true, 2, $rv$Appreciate the review, glad you're liking these!$rv$, '2026-08-14', '2026-08-12'),

  -- ── Lemon (Mitragynine) ──────────────────────────────────────────────────
  -- No Verified badge on Wix. Carries one photo; see the UPDATE at the bottom.
  ('lemon-mit-100', 'Noah', 5,
   $rv$Received as a bonus. I got these on top of my recent order of 83% powder. decided to try it out last night, as well as today and i'm a fan! like Adam said, they're great when added with 7oh. imo i could see this helping with lowering tolerance if you struggle with that. i'll be using my remaining tabs as a boost to the powder and buying more soon. using only half a tab (50mg) and 20-30mg of 7-oh seems to be the sweet spot for me. for reference my avg dose is ~35-40mg of pure 7-oh ( 40-50mg of 83% powder)$rv$,
   false, 1, $rv$Thanks for the review, glad you are liking them!$rv$, '2026-06-28', '2026-06-19'),

  ('lemon-mit-100', 'Adam Schumacher', 5,
   $rv$Smooth effects. Great balanced effect especially when you just use a little 7oh as well$rv$,
   true, 3, null, null, '2026-06-16'),

  ('lemon-mit-100', 'Markus', 5,
   $rv$Nice. Really smooth synergistic effects when combined with 7-OH. Still experimenting but these tabs make it easy to pair with different dose ratios.$rv$,
   true, 2, null, null, '2026-06-10'),

  -- Carries one photo; see the UPDATE at the bottom.
  ('lemon-mit-100', 'Thad', 5,
   $rv$Game Changer. Ha! These tablets are fantastic. Honestly can't find a single thing wrong with 'em. Having the equivalent mitragynine of my daily fat pile of powder in a well-pressed, scored, and mildly flavoured lemony tablet and a half? The convenience is wild. Something I'd been wishing we could get for a long time. Vendor is kind, support is lightning-fast and there are several options for shipping. This is where I'll be making return purchases. 5/5 easy.$rv$,
   true, 4, null, null, '2026-06-09')

) as v(product_id, name, rating, comment, verified, helpful_count, owner_reply, owner_reply_at, created_at)
where not exists (
  select 1 from public.reviews r
  where r.product_id = v.product_id
    and r.name = v.name
    and r.created_at = v.created_at
);

-- Check: expect these four, and 76 rows in total.
--   select product_id, count(*), round(avg(rating), 2) from public.reviews
--   group by product_id order by count(*) desc;

-- The two Lemon photos. Upload to `review-images` first. No hyphens in the
-- filenames, on purpose — see 2026_08_review_image_url_repair.sql.
--   update public.reviews set images = array[
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/lemonmit100thad1.webp'
--   ] where product_id = 'lemon-mit-100' and name = 'Thad';
--
--   update public.reviews set images = array[
--     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/lemonmit100noah1.webp'
--   ] where product_id = 'lemon-mit-100' and name = 'Noah';
