-- 7OHYEA — "Notify me when it's back" requests on out-of-stock products.
--
-- One row per (product, address) asking to be told. /api/restock-alert writes
-- them; /api/cron/restock-alerts emails each one once the product is buyable
-- again and stamps notified_at. Safe to run more than once.
--
-- Server-only, like the other thirteen: RLS on, NO policy, so anon and
-- authenticated read nothing and the service role (which bypasses RLS) is the
-- only way in. A list of customer emails with no reader in the browser.

create table if not exists public.restock_alerts (
  id           uuid primary key default gen_random_uuid(),
  product_id   text not null,
  email        text not null,
  created_at   timestamptz not null default now(),
  -- Set once the "back in stock" email has gone. A row is done the moment
  -- this is set; asking again later makes a NEW row (see the index below).
  notified_at  timestamptz,
  -- Sends that the provider refused. Given up on at 3 so one bad address is
  -- not retried every hour for ever.
  attempts     int not null default 0,
  last_error   text
);

-- One PENDING request per product per address, compared case-insensitively.
-- Partial on purpose: once notified, the same person may ask again the next
-- time it sells out. ⚠️ An EXPRESSION index cannot be named in PostgREST's
-- on_conflict (it takes column names only — the 42P10 the campaign retry hit),
-- so the route does a plain insert and treats 23505 as "already asked".
create unique index if not exists restock_alerts_pending_uniq
  on public.restock_alerts (product_id, lower(email))
  where notified_at is null;

create index if not exists restock_alerts_pending_idx
  on public.restock_alerts (product_id)
  where notified_at is null;

alter table public.restock_alerts enable row level security;

-- Refuse to commit if anyone has added a policy: one well-meaning "the
-- customer should see their own row" pass would hand this list to the browser.
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'restock_alerts') then
    raise exception 'restock_alerts must have NO RLS policy — it is server-only';
  end if;
end $$;

-- Tell the API layer the new table exists, so the hourly cron can read it
-- straight away instead of answering "not in the schema cache".
notify pgrst, 'reload schema';
