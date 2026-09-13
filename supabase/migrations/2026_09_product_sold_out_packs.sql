alter table public.products
  add column if not exists sold_out_packs integer[] not null default '{}'::integer[];

comment on column public.products.sold_out_packs is
  'Pack quantities taken off sale, e.g. {100,200}. Empty means every size in pack_prices is on sale. Deliberately separate from stock: stock is a unit count the reserve_stock RPC decrements under a row lock, this is a hand-set flag with no arithmetic behind it.';

-- Every entry must be a real pack quantity. The app cleans on read and on write,
-- but the column is reachable by any service-key caller, and a value outside
-- these bounds can only be a mistake: 0 and negatives are not quantities, and
-- cleanPackPrices already refuses a ladder above 1000, so a mark above it could
-- never match a size the store sells.
--
-- 🔴 A TRIGGER, NOT A CHECK CONSTRAINT, and not by preference — the first
-- version of this file WAS a check constraint and Postgres refused it outright:
--
--     ERROR: 0A000: cannot use subquery in check constraint
--
-- A CHECK may not contain a subquery, and "every element of this array is in
-- range" has no subquery-free spelling: `unnest` is a set-returning function, so
-- every way of aggregating over the elements (`not exists`, `min`, `max`,
-- `array_agg`) is a subquery by the time it is written down. Found by running it
-- against the live database on 2026-09-13, which is the only place it could have
-- been found: it is a planner-time refusal, so nothing static catches it, and
-- the whole DO block aborts inside the transaction leaving NOTHING applied — not
-- even the ALTER above it.
--
-- ⚠️ Do not "tidy" this back into a CHECK. It cannot work.
--
-- The trigger fires regardless of whether the writing role holds EXECUTE on the
-- function (Postgres does not permission-check a trigger function at fire time),
-- which is why the revokes below cannot break a checkout.
create or replace function public.products_sold_out_packs_guard()
returns trigger
language plpgsql
as $guard$
begin
  -- NULL and {} both mean "every size is on sale". Normalising here means the
  -- column is genuinely never null, which is what the app's reader assumes.
  if new.sold_out_packs is null then
    new.sold_out_packs := '{}'::integer[];
  end if;

  if exists (select 1 from unnest(new.sold_out_packs) q where q < 1 or q > 1000) then
    raise exception
      'sold_out_packs must hold pack quantities between 1 and 1000, got %',
      new.sold_out_packs;
  end if;

  return new;
end
$guard$;

-- Not security definer, so the lock-down assertion in
-- 2026_08_lock_down_rpcs_v2.sql does not apply — but both halves of the revoke
-- are written anyway, per the rule in CLAUDE.md: revoking from PUBLIC alone
-- leaves Supabase's own `anon=X/` grant sitting there.
revoke execute on function public.products_sold_out_packs_guard() from public;
revoke execute on function public.products_sold_out_packs_guard() from anon, authenticated;

drop trigger if exists products_sold_out_packs_guard on public.products;
create trigger products_sold_out_packs_guard
  before insert or update of sold_out_packs on public.products
  for each row execute function public.products_sold_out_packs_guard();

do $$
declare bad int;
begin
  -- Belt and braces: an earlier draft of this file tried to add a CHECK by this
  -- name. It could never have succeeded, but a database that somehow carries one
  -- would now have the rule stated twice.
  alter table public.products drop constraint if exists products_sold_out_packs_check;

  -- The trigger only guards rows written from now on, so existing data is
  -- checked once, here. A row out of range predates the guard and needs a
  -- person, not a silent fix.
  select count(*) into bad from public.products
   where exists (select 1 from unnest(sold_out_packs) q where q < 1 or q > 1000);
  if bad > 0 then
    raise exception 'sold_out_packs holds % row(s) with an out-of-range quantity', bad;
  end if;

  select count(*) into bad from public.products where cardinality(sold_out_packs) > 0;
  raise notice 'sold_out_packs ready. % product(s) have a size marked sold out.', bad;
end $$;

-- 🔴 Nothing is seeded. Every pack size on every product stays on sale, which
-- is the state the store is in today and the only safe default: seeding a mark
-- here would take a size off the shelf that nobody asked to remove, and it
-- would be invisible — the tile simply greys out. The owner ticks what is
-- actually gone, in /admin -> Products -> Edit.
--
-- Re-running this file is a no-op for the same reason: `add column if not
-- exists` leaves an existing column and its data alone, so a replay cannot
-- undo the owner's marks. Same trap 2026_09_product_featured.sql hit by
-- guarding on the value rather than on the column's existence.
