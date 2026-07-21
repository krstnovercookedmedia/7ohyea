-- Traffic-source attribution on orders (Option A — native first-party engine).
-- Adds queryable columns so each order can be traced to its organic origin
-- (google / reddit / direct / referral, plus UTM campaign + landing page).
-- Safe to run multiple times.

alter table public.orders add column if not exists source    text;
alter table public.orders add column if not exists medium    text;
alter table public.orders add column if not exists campaign  text;
alter table public.orders add column if not exists referrer  text;
alter table public.orders add column if not exists landing   text;

-- Index the source so "orders by traffic source" reports stay fast.
create index if not exists orders_source_idx on public.orders (source);
