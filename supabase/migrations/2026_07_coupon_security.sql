-- Secure, one-time-per-account coupons.
alter table public.discount_codes add column if not exists per_account_limit int default 1;
alter table public.discount_codes add column if not exists login_required boolean not null default true;

create table if not exists public.coupon_redemptions (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,
  user_id     uuid,
  email       text,
  norm_email  text,       -- normalized to defeat dot/plus-tag email tricks
  order_number text,
  created_at  timestamptz not null default now()
);
create index if not exists coupon_redemptions_code_user_idx  on public.coupon_redemptions (code, user_id);
create index if not exists coupon_redemptions_code_email_idx on public.coupon_redemptions (code, norm_email);
alter table public.coupon_redemptions enable row level security;
-- (no policies: service role only)
