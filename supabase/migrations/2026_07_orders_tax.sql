-- Adds tax tracking to orders, and fixes a pre-existing bug: both order-
-- creation paths (e-transfer/crypto and Stripe) already try to save
-- discount_code / discount_amount on every order, but those columns were
-- never created — so any order using a promo code was silently failing to
-- save. This adds them (safe/no-op if already present) alongside the new
-- tax column. Paste into Supabase -> SQL Editor -> Run.

alter table public.orders
  add column if not exists tax numeric not null default 0,
  add column if not exists discount_code text,
  add column if not exists discount_amount numeric not null default 0;
