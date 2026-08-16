-- Reviews migrated from the old Wix site — third batch, plus a date correction.
-- Product: mojito-15  ("15 mg 7OH Tablet — Mojito (Mint/Lime)")
-- 2 reviews · both 5 stars, so the page average is 5.0.
--
-- Source: pasted verbatim from the Wix page on 2026-08-15. NOT transcribed from a
-- screenshot — the first batch was, and it produced about a dozen errors the
-- owner had to catch by hand (names, dates, and typos "corrected" that were in
-- the originals). Do not transcribe reviews from images.
--
-- Conventions, matching the two earlier batches:
--   • the reviews table has no title column, so the Wix title is folded in as the
--     first sentence of the comment;
--   • approved=true and verified=true so they show live immediately (which also
--     means the admin approve action never runs, so no review points are awarded
--     — correct, these reviewers have no accounts here);
--   • helpful_count comes from Wix's "Yes (n)"; a bare "Yes" is 0;
--   • owner replies are dated when they were written, not when imported.
--
-- Text is dollar-quoted ($rv$...$rv$): these comments mix straight and curly
-- apostrophes and contain an emoji, and hand-doubling the straight quotes while
-- leaving the curly ones alone is exactly the edit that silently corrupts a
-- customer's words. Dollar quoting needs no escaping at all.
--
-- Safe to run twice: the guard skips any review already present for this product
-- under the same name. Step 2 is guarded on the year, so re-running is a no-op.

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 1 — the two Mojito reviews.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
select v.product_id, v.name, v.rating, v.comment, true, false, true, v.helpful_count, v.owner_reply, v.owner_reply_at, v.created_at
from (values
  -- Wix showed this one as "3 days ago" rather than a date. The page was copied
  -- on 2026-08-15, so that is 2026-08-12. This is also the row that dates the
  -- whole import — see step 2.
  ('mojito-15', 'Alli', 5,
   $rv$Amazing product. I found this site a couple of days ago and after reading many reviews, I decided to order a few tabs to see if they helped my pain. I actually woke up with a migraine today and normally nothing gets rid of them. NOTHING. These were delivered this morning and I'm astonished how well they work. I will absolutely be back.$rv$,
   0, null::text, null::timestamptz, '2026-08-12'::timestamptz),

  -- Title ends in "!", so it is folded in without adding a period after it.
  ('mojito-15', 'Michele', 5,
   $rv$This is my favourite! The 15mg mojito is my favourite tablet. I live with chronic pain and migraines. It’s just the right strength to numb the pain so I can carry on with my day. My orders are always delivered within a couple of days 😊$rv$,
   1,
   $rv$Thanks for your review! It's a favorite here too :)$rv$,
   '2026-07-24', '2026-07-24')
) as v(product_id, name, rating, comment, helpful_count, owner_reply, owner_reply_at, created_at)
where not exists (
  select 1 from public.reviews r
  where r.product_id = v.product_id and r.name = v.name
);

-- Check: expect 2 rows, avg 5.00.
--   select count(*), round(avg(rating), 2) from public.reviews
--   where product_id = 'mojito-15' and approved;

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 2 — correct the year on the two EARLIER batches.
-- ─────────────────────────────────────────────────────────────────────────────
--
-- 🔴 The first two batches were dated 2025, and that is almost certainly wrong
-- by a year. Both files say so themselves: Wix showed month/day with no year, and
-- 2025 was a guess.
--
-- What settles it is Alli's review above. Wix rendered it as "3 days ago" while
-- rendering Michele's, a month older, as "Jul 24" — no year on either. A site
-- that omits the year is omitting the CURRENT year; it prints "Jul 24, 2025" for
-- anything older. So every no-year date in the import is 2026, and the copy date
-- (2026-08-15) puts them all in the preceding three months, which fits.
--
-- Consequence of leaving it: ten reviews sit a year in the past, the product
-- pages read as if nobody has reviewed them since last summer, and Google's
-- review markup carries the wrong dates.
--
-- ⚠️ Verify before running, since it costs one glance and I cannot reach the Wix
-- site from here: open the old product page and look at whether any review shows
-- a year. If one of these DOES show "2025", skip this statement. To undo it,
-- run the same statement with `- interval '1 year'` and `> '2026-01-01'`.
--
-- Scoped by product AND year, so it only touches the imported rows and running
-- it twice does nothing the second time.

update public.reviews
   set created_at     = created_at     + interval '1 year',
       owner_reply_at = owner_reply_at + interval '1 year'
 where product_id in ('berry-cherry-15', 'fullspectrum-mint-15')
   and created_at < '2026-01-01';

-- Check: expect zero rows left before 2026 across all three imported products.
--   select product_id, name, created_at::date from public.reviews
--   where product_id in ('berry-cherry-15', 'fullspectrum-mint-15', 'mojito-15')
--   order by created_at desc;
