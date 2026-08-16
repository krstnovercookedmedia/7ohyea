-- Reviews migrated from the old Wix site.
-- Product: fullspectrum-mint-15  ("15 mg 7OH / 40 mg Mitragynine Full Spectrum Tablet — Mint")
-- 4 reviews · avg 4.8. approved=true and verified=true so they show live immediately.
-- The old page had a review TITLE + body; since the reviews table has no title
-- column, the title is folded in as the first sentence of the comment.
-- DATES: the old site showed only month/day, no year. These originally guessed
-- 2025 and that was wrong — corrected to 2026 on 2026-08-16. Wix omits the year
-- for the current one and prints it ("Jul 24, 2025") for anything older; a review
-- on the Mojito page rendered as "3 days ago" on 2026-08-15 and "4 days ago" the
-- next day, both resolving to 2026-08-12, which dates the whole scrape. See
-- 2026_08_reviews_mojito.sql — it carries the repair for rows already inserted
-- here at 2025, since fixing this file alone does nothing to a live database.
--
-- Paste into Supabase → SQL Editor → Run. Safe to run twice: the guard skips any
-- review already present for this product under the same name.
--
-- That guard was added 2026-08-16, after this file had already been applied. As a
-- plain `insert ... values` it had no guard at all, and running it a second time
-- silently duplicated all four reviews — caught by replaying the three review
-- migrations against a scratch Postgres, where the mint batch came back as eight
-- rows. Nothing about that failure is visible in the SQL editor: it reports
-- INSERT 0 4 and looks like it worked.

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
select v.product_id, v.name, v.rating, v.comment, true, false, true, v.helpful_count, v.owner_reply, v.owner_reply_at, v.created_at
from (values
  ('fullspectrum-mint-15', 'Nadia', 5,
   'Too good. Took half and fought the urge to sleep. Beautiful euphoric feeling. It''s really strong so start low and take 1/2 hr to kick in for me.',
   0, null::text, null::timestamptz, '2026-07-17'::timestamptz),

  ('fullspectrum-mint-15', 'Alvin S.', 4,
   'Pretty good. Feels stronger than the plain. Naturally.',
   0, null, null, '2026-07-14'),

  ('fullspectrum-mint-15', 'Sheamus Pearson', 5,
   'Awesome love the mix. Love the full spectrum wit the 7 n the new pill shape fixed all my problems so another banger product just need mgm, c9 and pusdo',
   1, null, null, '2026-07-04'),

  ('fullspectrum-mint-15', 'Tom', 5,
   'Great addition. These are very delightful. The proportions of this blend are spot on. A great new addition to the lineup and the mint is a nice change from all the artifical flavors. Great value and only downside is the size is a bit bulky.',
   3,
   'Thanks for leaving a review Tom! Check out this latest batch, they are the same size as all our other tabs now',
   '2026-07-04', '2026-07-02')
) as v(product_id, name, rating, comment, helpful_count, owner_reply, owner_reply_at, created_at)
where not exists (
  select 1 from public.reviews r
  where r.product_id = v.product_id and r.name = v.name
);

-- If this file was run twice BEFORE the guard existed, the duplicates are still
-- there. Check, and de-duplicate keeping the earliest row of each name:
--   select name, count(*) from public.reviews
--   where product_id = 'fullspectrum-mint-15' group by name having count(*) > 1;
--
--   delete from public.reviews r using public.reviews keep
--    where r.product_id = 'fullspectrum-mint-15'
--      and keep.product_id = r.product_id and keep.name = r.name
--      and (keep.created_at, keep.id) < (r.created_at, r.id);
