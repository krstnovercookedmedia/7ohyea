-- Loyalty points — earn 1 point per $1 of net product spend (once an order is
-- actually paid), redeem at an admin-configurable dollar rate. Account holders
-- only; guest / e-transfer-without-login orders neither earn nor redeem.
-- Safe to run multiple times.

-- Points fields on orders. user_id links the order to the account that placed
-- it (null for guests); points_redeemed / points_discount record any redemption
-- applied at checkout.
alter table public.orders add column if not exists user_id         uuid;
alter table public.orders add column if not exists points_redeemed int;
alter table public.orders add column if not exists points_discount numeric;

create index if not exists orders_user_id_idx on public.orders (user_id);

-- Append-only ledger. One 'earn' and/or one 'redeem' row per order; the balance
-- is just sum(points). points is signed: earn is positive, redeem is negative.
create table if not exists public.loyalty_points (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  order_id   uuid references public.orders(id) on delete set null,
  type       text not null check (type in ('earn', 'redeem')),
  points     int  not null,
  created_at timestamptz not null default now()
);

create index if not exists loyalty_points_user_idx on public.loyalty_points (user_id);

-- Idempotency: awarding the same order twice (Stripe retries, a re-saved
-- e-transfer order) can't double-insert an earn or a redeem row.
create unique index if not exists loyalty_points_order_type_idx
  on public.loyalty_points (order_id, type);

alter table public.loyalty_points enable row level security;

-- Account holders can read their own ledger; all writes go through the service
-- role (which bypasses RLS), so there is no insert/update/delete policy.
drop policy if exists loyalty_points_select_own on public.loyalty_points;
create policy loyalty_points_select_own on public.loyalty_points
  for select using (auth.uid() = user_id);

-- Admin-configurable settings. Seeded on first run; existing values are kept.
insert into public.site_content (key, value)
values ('loyalty_enabled', '1'), ('loyalty_redeem_rate', '0.05')
on conflict (key) do nothing;
