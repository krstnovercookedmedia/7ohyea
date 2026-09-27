-- Private staff notes on an order (2026-09-27), owner's request via the client:
-- "a place for me to add notes to orders that only I can see".
--
-- 🔴 IT IS ITS OWN TABLE, AND A COLUMN ON `orders` COULD NOT HAVE WORKED.
-- `orders_select_own` (2026_08_rls_initplan_perf.sql) grants a signed-in
-- customer SELECT on their own order rows:
--
--     user_id = auth.uid() or lower(email) = lower(auth.jwt() ->> 'email')
--
-- RLS is ROW-level, not column-level. It grants the whole row, so
-- `orders.staff_notes` would be readable by the customer the note is about —
-- and not only in theory: `src/app/account/page.tsx` does a plain
-- `.from('orders').select('*')` through the browser's own client, so the text
-- would arrive in their network tab whether or not anything rendered it. Even
-- narrowing that select fixes nothing, because the customer holds a real token
-- and can ask PostgREST for `?select=staff_notes` directly.
--
-- Column-level `revoke select (staff_notes) ... from authenticated` was
-- considered and is worse than useless here: Postgres then errors the
-- customer's `select('*')` outright, so the account page would break for
-- everyone rather than leak for one.
--
-- Hence a separate table with RLS on and no policy — the standing pattern for
-- the thirteen server-only tables in this project (see `error_log`). anon and
-- authenticated read nothing at all; `service_role` bypasses RLS, and every
-- read and write of this table goes through `/api/admin/order-notes` behind the
-- `orders` permission.
--
-- ⚠️ `orders.notes` is a DIFFERENT and older field: the CUSTOMER's note typed
-- at checkout (2026_09_order_notes.sql), which is shown to them on their own
-- order and printed in the confirmation email. The two are never merged and
-- never rendered in the same block — a staff note appearing where the customer
-- expects their own words back is the whole failure this table exists to avoid.
--
-- ONE note per order (`order_id` is the primary key), edited in place rather
-- than appended to. That is what was asked for; a thread would need an author
-- column that means something, and there is one person using this.
--
-- `on delete cascade`: a deleted order's private note has nothing left to be
-- about, and leaving orphans behind would make this table grow with rows
-- nothing can ever display.
--
-- Safe to run more than once.

begin;

create table if not exists public.order_notes (
  order_id   uuid primary key references public.orders(id) on delete cascade,
  note       text not null,
  -- Who last wrote it. Free text, because an admin session's identity is an
  -- email for a staff account and the literal word 'owner' or 'developer' for
  -- the two password-only logins — there is no `admin_users` row behind those,
  -- so a foreign key would refuse exactly the person this feature is for.
  updated_by text,
  updated_at timestamptz not null default now()
);

-- Service-role only. RLS on with no policy = anon and authenticated read
-- nothing. This is the one property the whole feature rests on, so it is not
-- left to a `revoke`: a policy added later by mistake would be visible in the
-- advisor, where a missing revoke would not.
alter table public.order_notes enable row level security;

do $$
declare n int;
begin
  if not exists (
    select 1 from information_schema.tables
     where table_schema = 'public' and table_name = 'order_notes'
  ) then
    raise exception 'order_notes was not created. Rolling back.';
  end if;

  -- The safety property, asserted rather than assumed. A policy here would
  -- hand these notes to the customer they are about, silently, and nothing on
  -- any screen would say so.
  if exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'order_notes'
  ) then
    raise exception 'order_notes has a policy on it. These notes are staff-only — remove it. Rolling back.';
  end if;

  if not exists (
    select 1 from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relname = 'order_notes' and c.relrowsecurity
  ) then
    raise exception 'order_notes does not have row level security on. Rolling back.';
  end if;

  select count(*) into n from public.order_notes;
  raise notice 'order_notes ready, RLS on, no policy. % note(s) stored.', n;
  if n = 0 then
    raise notice 'None yet, which is expected — nothing could write one before now.';
  end if;
end $$;

commit;
