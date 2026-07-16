-- ============================================================
-- 7OHYEA — missing tables migration
-- Creates tables the app code uses that were never in the original
-- schema.sql: reviews, discount_codes (+ increment_discount_uses()),
-- subscribers. Without these, reviews / promo codes / newsletter signups
-- fail silently. Safe to run more than once.
-- Paste into Supabase → SQL Editor → Run.
-- ============================================================

-- ---- REVIEWS ------------------------------------------------
create table if not exists public.reviews (
  id             uuid primary key default gen_random_uuid(),
  product_id     text not null,
  name           text not null,
  role           text,
  email          text,
  rating         numeric(2,1) not null check (rating >= 1 and rating <= 5),
  comment        text not null,
  approved       boolean not null default false,
  featured       boolean not null default false,
  verified       boolean not null default true,
  helpful_count  integer not null default 0,
  owner_reply    text,
  owner_reply_at timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists reviews_product_idx  on public.reviews (product_id);
create index if not exists reviews_approved_idx on public.reviews (approved);

alter table public.reviews enable row level security;
drop policy if exists "reviews_public_read_approved" on public.reviews;
create policy "reviews_public_read_approved"
  on public.reviews for select using (approved = true);

-- ---- DISCOUNT CODES ----------------------------------------
create table if not exists public.discount_codes (
  id          uuid primary key default gen_random_uuid(),
  code        text unique not null,
  type        text not null default 'percent' check (type in ('percent','fixed')),
  value       numeric not null default 0,
  active      boolean not null default true,
  max_uses    integer,
  uses_count  integer not null default 0,
  expires_at  timestamptz,
  created_at  timestamptz not null default now()
);
alter table public.discount_codes enable row level security;
-- (no public policy — only the server's service role reads/writes codes)

create or replace function public.increment_discount_uses(code_val text)
returns void language sql security definer as $$
  update public.discount_codes
     set uses_count = uses_count + 1
   where upper(code) = upper(code_val);
$$;

-- ---- SUBSCRIBERS (newsletter) ------------------------------
create table if not exists public.subscribers (
  id            uuid primary key default gen_random_uuid(),
  email         text unique not null,
  subscribed_at timestamptz not null default now()
);
alter table public.subscribers enable row level security;
-- (no public policy — only the server's service role reads the list)
