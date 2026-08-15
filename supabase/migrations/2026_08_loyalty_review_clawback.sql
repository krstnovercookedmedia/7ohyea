-- Loyalty points — review clawback.
-- Approving a review pays a point; unapproving or deleting it has to take that
-- point back, or a review pulled as spam still costs the store its reward.
--
-- The reversal is a separate row rather than a delete, because the ledger is
-- append-only (balance = sum(points)) — and it needs its own type, for the same
-- reason 'reverse_referral' does: the reversal can't reuse the awarding row's
-- ref, since the unique (user_id, ref) index would make it collide with the very
-- row it is meant to negate. See src/lib/loyalty.ts reverseReviewPoints.
--
-- Without this the upsert fails the check constraint, and because the admin
-- route treats loyalty as best-effort the failure is swallowed: unapproving
-- would look like it worked while the points stayed put.
-- Safe to run multiple times.
--
-- To confirm it took, this must list 'reverse_review':
--   select pg_get_constraintdef(oid) from pg_constraint
--   where conname = 'loyalty_points_type_check';

alter table public.loyalty_points drop constraint if exists loyalty_points_type_check;
alter table public.loyalty_points
  add constraint loyalty_points_type_check
  check (type in (
    'earn', 'redeem', 'reverse', 'reverse_referral', 'reverse_review',
    'signup', 'referral', 'review', 'adjust', 'expire'
  ));
