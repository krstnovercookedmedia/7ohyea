-- Let the owner choose which products appear in Top Picks (2026-09-06).
--
-- WHY A COLUMN AND NOT A site_content ROW. CLAUDE.md is explicit that
-- `site_content` must not get a generic editor again: it held the loyalty rates,
-- the page copy and the chat settings behind one unvalidated key/value box, and
-- the loyalty rows came out of it after `2%` was accepted into an earn rate.
-- A boolean on the product it describes is edited in the Products tab, under the
-- `products` permission that already exists, through the PATCH route that
-- already validates.
--
-- WHY NOT JUST EDIT FEATURED_IDS. That is a code constant, so changing the four
-- featured products meant a developer and a deploy. It also went stale in
-- exactly the way this kind of list does: it named `orange-50` after that
-- product was switched off, so Top Picks rendered three cards in a four-column
-- grid — a missing product that reads as a layout fault.
--
-- 🔴 DEFAULT false, NOT true. A new product joining Top Picks silently, because
-- someone added it, is the wrong default: that row is the most valuable space
-- on the home page and belongs to a deliberate choice.
--
-- ⚠️ NULL vs false matters to the storefront. Before this runs, the column does
-- not exist, so `featured` reads as undefined on every product and the home page
-- falls back to the built-in FEATURED_IDS — the site keeps working on a database
-- that has not been migrated. After it runs, false means "the owner has not
-- picked this one" and an empty Top Picks section correctly disappears. Same
-- distinction as dbFallback.ts draws between "answered with nothing" and "could
-- not answer".
--
-- Safe to run more than once.

begin;

-- 🔴 THE SEED RUNS ONLY ON THE RUN THAT CREATES THE COLUMN, and that is not
-- fussiness. The first version guarded the seed with `and featured = false`,
-- which is precisely the state of a product the owner has just UNTICKED — so
-- re-running this file re-featured it and silently undid their choice. Caught
-- by replaying against a scratch Postgres: untick blue-razz-30, run again, and
-- it comes back. Exactly the class of bug the stale seeds in
-- 2026_07_loyalty_points_v2.sql were.
--
-- Checking `featured = false` cannot distinguish "never set" from "deliberately
-- turned off". Whether the COLUMN already existed can, so that is what decides.
do $$
declare had_column boolean; n int; inactive int;
begin
  select exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products'
       and column_name = 'featured'
  ) into had_column;

  alter table public.products
    add column if not exists featured boolean not null default false;

  if not had_column then
    -- What the code featured, kept in step with FEATURED_IDS in products.ts.
    -- The 50 mg slot has swapped twice: orange-50 was off when this file was
    -- written so fruit-punch-50 took it, and on 2026-10-13 the redirect-drift
    -- cron found that reversed. `and active = true` makes a replay
    -- self-correcting either way -- a switched-off id is simply not seeded, so
    -- the worst a stale list here can do is seed three instead of four.
    update public.products
       set featured = true
     where id in ('berry-cherry-15', 'blue-razz-30', 'orange-50', 'lemon-mit-100')
       and active = true;
    raise notice 'featured column created and seeded';
  else
    raise notice 'featured column already existed; leaving the choices alone';
  end if;

  select count(*) into n from public.products where featured and active;
  raise notice 'Top Picks now shows % product(s)', n;

  -- A featured product that is switched off is invisible on the storefront but
  -- still looks chosen in /admin. Worth saying out loud rather than leaving the
  -- owner to wonder why the row is short.
  select count(*) into inactive from public.products where featured and not active;
  if inactive > 0 then
    raise notice 'WARNING: % featured product(s) are INACTIVE and will not appear', inactive;
  end if;

  if n = 0 then
    raise notice 'No products are featured, so the Top Picks section will not render.';
  end if;
end $$;

commit;
