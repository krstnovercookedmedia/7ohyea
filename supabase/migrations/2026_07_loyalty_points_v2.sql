-- Loyalty points — round 2. Builds on 2026_07_loyalty_points.sql to add:
--   • refund/cancel clawback (a 'reverse' ledger entry),
--   • signup / review / referral bonuses,
--   • redemption guardrails (minimum + max % of order),
--   • VIP earn multipliers (tiers by lifetime paid spend).
-- Safe to run multiple times.

-- 1. Ledger entry types. The original table only allowed 'earn' / 'redeem';
--    widen the check so the new bonus + reversal rows are valid.
alter table public.loyalty_points drop constraint if exists loyalty_points_type_check;
alter table public.loyalty_points
  add constraint loyalty_points_type_check
  check (type in ('earn', 'redeem', 'reverse', 'signup', 'referral', 'review', 'adjust'));

-- 2. Idempotency key for order-less awards. The existing (order_id, type)
--    unique index doesn't constrain rows whose order_id is NULL (Postgres lets
--    unlimited NULLs into a unique index), so signup/review/referral awards need
--    their own dedup key. ref examples: 'signup', 'review:<reviewId>',
--    'referral:<orderId>'.
alter table public.loyalty_points add column if not exists ref text;

-- Full (non-partial) unique index so `on conflict (user_id, ref)` upserts match
-- it. ref is NULL for order-based rows (earn/redeem/reverse) and Postgres treats
-- NULLs as distinct, so this still allows many order rows per user — it only
-- dedups the order-less bonuses (signup/review/referral) that set a ref.
create unique index if not exists loyalty_points_user_ref_idx
  on public.loyalty_points (user_id, ref);

-- 3. Referrals. Each account gets one shareable code; a referred order records
--    the code it used so the referrer can be credited once that order is paid.
create table if not exists public.loyalty_referral_codes (
  code       text primary key,
  user_id    uuid not null unique,
  created_at timestamptz not null default now()
);

alter table public.loyalty_referral_codes enable row level security;

-- A referral code is public by design (people share it), so anyone may read the
-- table to resolve a code → owner. All writes go through the service role.
drop policy if exists loyalty_referral_codes_select on public.loyalty_referral_codes;
create policy loyalty_referral_codes_select on public.loyalty_referral_codes
  for select using (true);

-- The code a customer entered at checkout (null for organic orders).
alter table public.orders add column if not exists referral_code text;

-- 4. New admin-configurable settings. Seeded on first run; existing values kept.
--    signup/review/referral bonuses in points; min_redeem is the fewest points
--    that can be spent at once; max_redeem_pct caps how much of an order points
--    may cover; tierN_threshold is lifetime paid $ to reach a tier and tierN_mult
--    is that tier's earn multiplier.
insert into public.site_content (key, value) values
  ('loyalty_earn_rate',       '1'),
  ('loyalty_signup_bonus',    '100'),
  ('loyalty_review_points',   '50'),
  ('loyalty_referral_points', '200'),
  ('loyalty_min_redeem',      '0'),
  ('loyalty_max_redeem_pct',  '100'),
  ('loyalty_tier2_threshold', '500'),
  ('loyalty_tier2_mult',      '1.25'),
  ('loyalty_tier3_threshold', '1500'),
  ('loyalty_tier3_mult',      '1.5')
on conflict (key) do nothing;
