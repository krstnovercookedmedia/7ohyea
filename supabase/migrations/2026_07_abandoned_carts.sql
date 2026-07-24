-- Abandoned-checkout recovery.
-- Saves a customer's in-progress checkout (email + items) so a daily cron can
-- email them a $5 code if they don't complete the order. Paste into
-- Supabase → SQL Editor → Run. Safe to run more than once.

create table if not exists public.abandoned_carts (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  norm_email    text not null unique,      -- one row per customer (dedup key)
  items         jsonb not null default '[]'::jsonb,
  subtotal      numeric not null default 0,
  reminded_at   timestamptz,               -- set when the recovery email is sent
  converted_at  timestamptz,               -- set when they place an order
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Cron filters on these; index keeps it fast as the table grows.
create index if not exists abandoned_carts_pending_idx
  on public.abandoned_carts (updated_at)
  where reminded_at is null and converted_at is null;

-- Service-role-only access (matches the app's other private tables).
alter table public.abandoned_carts enable row level security;

-- The $5 recovery code the email hands out. Guests can use it (login_required
-- = false); $25 minimum order so it can't be applied to a single small item.
insert into public.discount_codes (code, type, value, min_order, active, login_required, max_uses)
select 'COMEBACK5', 'fixed', 5, 25, true, false, null
where not exists (select 1 from public.discount_codes where code = 'COMEBACK5');
