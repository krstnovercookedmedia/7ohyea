alter table public.products
  add column if not exists sold_out_packs integer[] not null default '{}'::integer[];

comment on column public.products.sold_out_packs is
  'Pack quantities taken off sale, e.g. {100,200}. Empty means every size in pack_prices is on sale. Deliberately separate from stock: stock is a unit count the reserve_stock RPC decrements under a row lock, this is a hand-set flag with no arithmetic behind it.';

do $$
declare bad int;
begin
  -- Every entry must be a real pack quantity. The app cleans on read and on
  -- write, but the column is reachable by any service-key caller, and a value
  -- outside these bounds can only be a mistake: 0 and negatives are not
  -- quantities, and cleanPackPrices already refuses a ladder above 1000, so a
  -- mark above it could never match a size the store sells.
  --
  -- A CHECK cannot express "every element of the array", so this is the
  -- constraint written as one: unnest, count what fails.
  if not exists (
    select 1 from information_schema.constraint_column_usage
    where table_schema = 'public' and table_name = 'products'
      and constraint_name = 'products_sold_out_packs_check'
  ) then
    alter table public.products
      add constraint products_sold_out_packs_check
      check (
        sold_out_packs is not null
        and not exists (
          select 1 from unnest(sold_out_packs) q where q < 1 or q > 1000
        )
      );
  end if;

  select count(*) into bad from public.products
   where exists (select 1 from unnest(sold_out_packs) q where q < 1 or q > 1000);
  if bad > 0 then
    raise exception 'sold_out_packs holds % row(s) with an out-of-range quantity', bad;
  end if;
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
