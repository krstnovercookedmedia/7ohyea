-- Review features: Verified badge, "was this helpful" counts, and Store Owner replies.
-- Safe to run more than once (IF NOT EXISTS). Paste into Supabase → SQL Editor → Run.

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS verified       boolean     DEFAULT true,
  ADD COLUMN IF NOT EXISTS helpful_count  integer     DEFAULT 0,
  ADD COLUMN IF NOT EXISTS owner_reply    text,
  ADD COLUMN IF NOT EXISTS owner_reply_at timestamptz;

-- Existing rows: mark as verified so the badge shows on current reviews.
UPDATE public.reviews SET verified = true WHERE verified IS NULL;
