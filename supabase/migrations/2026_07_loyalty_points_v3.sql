-- Loyalty points — round 3: expiration + retention emails.
-- Adds an 'expire' ledger type and a small notices table used to dedup the
-- expiry-warning and win-back emails (so a customer is never spammed).
-- Safe to run multiple times.

alter table public.loyalty_points drop constraint if exists loyalty_points_type_check;
alter table public.loyalty_points
  add constraint loyalty_points_type_check
  check (type in ('earn', 'redeem', 'reverse', 'signup', 'referral', 'review', 'adjust', 'expire'));

-- One row per (account, notice kind). marker carries context (e.g. the expiry
-- date a warning was sent for) so a fresh cycle can warn again later.
create table if not exists public.loyalty_notices (
  user_id uuid  not null,
  kind    text  not null,
  marker  text,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind)
);

alter table public.loyalty_notices enable row level security;
-- Service-role only (the crons); no policy means anon/authenticated can't read it.
