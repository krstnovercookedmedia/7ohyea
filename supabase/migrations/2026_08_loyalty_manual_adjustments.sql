-- Loyalty points — a note and an author on every ledger row.
--
-- /admin → Loyalty can now hand points to a customer directly (a goodwill
-- gesture, a competition prize, fixing something that went wrong). The ledger
-- already allowed type = 'adjust' — see 2026_07_loyalty_points_v2.sql — but it
-- had nowhere to record WHY, and a bare "adjust +50" three months later is
-- indistinguishable from a mistake. These are dollars: 50 points at $0.50 is $25
-- off a future order, so a manual grant needs to be explainable.
--
-- Two columns rather than one:
--   • note       — the reason, typed by whoever made the grant. Required by the
--                  API for a manual adjustment, nullable here because every
--                  automatic row (earn, redeem, signup, referral…) leaves it
--                  empty and backfilling a reason onto those would be inventing
--                  one.
--   • created_by — which admin did it. Staff accounts can be granted the
--                  'loyalty' permission, so "the owner did it" is no longer a
--                  safe assumption.
--
-- Nothing reads these except the admin ledger view; adding them cannot affect
-- balances, which are still just sum(points).
-- Safe to run multiple times.

alter table public.loyalty_points add column if not exists note       text;
alter table public.loyalty_points add column if not exists created_by text;

-- The ledger view lists newest-first across all accounts. Without this it is a
-- sequential scan plus a sort on every load of the Loyalty tab; the existing
-- index is on user_id, which that query doesn't filter by.
create index if not exists loyalty_points_created_at_idx
  on public.loyalty_points (created_at desc);

-- To confirm it took, this must return two rows:
--   select column_name from information_schema.columns
--   where table_schema = 'public' and table_name = 'loyalty_points'
--     and column_name in ('note', 'created_by');
