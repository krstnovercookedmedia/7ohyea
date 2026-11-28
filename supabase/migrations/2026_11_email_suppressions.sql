-- 7OHYEA — email suppression list + reorder-reminder dedup (2026-11-28).
--
-- Applied BY HAND like every migration here. Safe to run more than once.
--
-- 1. public.email_suppressions — one row per address that must not receive
--    marketing email again. /api/unsubscribe writes it beside deleting the
--    subscriber row. Deleting alone was not enough: the admin bulk import (and
--    any future path that ADDS addresses) had no way to know somebody had
--    already said no, so re-pasting an old customer list silently re-subscribed
--    everyone who had unsubscribed. See src/lib/emailSuppression.ts.
--
--    Stored LOWERCASED (the code lowercases before every read and write), so the
--    plain primary key is enough — no expression index for PostgREST's
--    on_conflict to choke on (the 42P10 the campaign retry hit).
--
--    Server-only, like the other server tables: RLS on, NO policy, so anon and
--    authenticated read nothing and the service role (which bypasses RLS) is the
--    only way in. A list of people who asked to be left alone must never be
--    readable from a browser.
--
-- 2. orders.reorder_reminded_at — OPTIONAL since 2026-11-28. The reorder
--    reminder now dedups from email_log (the row sendEmail writes for every
--    accepted send), so it runs whether or not this column exists. Kept so a
--    replay of this file is unchanged; selectReorderReminders still honours it
--    if anything ever populates it.

create table if not exists public.email_suppressions (
  email      text primary key,
  reason     text,
  created_at timestamptz not null default now()
);

alter table public.email_suppressions enable row level security;

alter table public.orders add column if not exists reorder_reminded_at timestamptz;

-- Refuse to commit if anyone has added a policy to the suppression list.
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'email_suppressions') then
    raise exception 'email_suppressions must have NO RLS policy — it is server-only';
  end if;
end $$;

notify pgrst, 'reload schema';
