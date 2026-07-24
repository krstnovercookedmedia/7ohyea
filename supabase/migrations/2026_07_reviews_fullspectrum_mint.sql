-- Reviews migrated from the old Wix site.
-- Product: fullspectrum-mint-15  ("15 mg 7OH / 40 mg Mitragynine Full Spectrum Tablet — Mint")
-- 4 reviews · avg 4.8. approved=true and verified=true so they show live immediately.
-- The old page had a review TITLE + body; since the reviews table has no title
-- column, the title is folded in as the first sentence of the comment.
-- NOTE: the old site showed only month/day (no year). Assumed 2025 — change the
-- year in the created_at values below if these reviews were from a different year.
--
-- Paste into Supabase → SQL Editor → Run.

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
values
  ('fullspectrum-mint-15', 'Nadia', 5,
   'Too good. Took half and fought the urge to sleep. Beautiful euphoric feeling. It''s really strong so start low and take 1/2 hr to kick in for me.',
   true, false, true, 0, null, null, '2025-07-17'),

  ('fullspectrum-mint-15', 'Alvin S.', 4,
   'Pretty good. Feels stronger than the plain. Naturally.',
   true, false, true, 0, null, null, '2025-07-14'),

  ('fullspectrum-mint-15', 'Sheamus Pearson', 5,
   'Awesome love the mix. Love the full spectrum wit the 7 n the new pill shape fixed all my problems so another banger product just need mgm, c9 and pusdo',
   true, false, true, 1, null, null, '2025-07-04'),

  ('fullspectrum-mint-15', 'Tom', 5,
   'Great addition. These are very delightful. The proportions of this blend are spot on. A great new addition to the lineup and the mint is a nice change from all the artifical flavors. Great value and only downside is the size is a bit bulky.',
   true, false, true, 3,
   'Thanks for leaving a review Tom! Check out this latest batch, they are the same size as all our other tabs now',
   '2025-07-04', '2025-07-02');
