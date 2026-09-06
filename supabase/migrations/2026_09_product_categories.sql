-- MGM-15 moves out of the 7OH tablet category (2026-09-06).
--
-- 🔴 WHY THIS IS SQL AND NOT JUST products.ts. `/api/products` serves database
-- rows whenever it can reach them; src/lib/products.ts is only the outage
-- fallback. Without this statement the code says `mgm` and the live storefront
-- still says `tab7oh`, so the MGM-15 chip never appears and the tablet stays
-- filed under 7OH.
--
-- WHY IT MATTERS. MGM-15 is a different compound from 7-hydroxymitragynine.
-- Listing "30 mg MGM-15 Tablet - Cherry" under "7OH tablets" tells a customer
-- filtering for 7OH that this is one, which is the same confusion redirects.ts
-- refuses to make when it declines to send the `50mg-sr17018-tablet-orange`
-- slug to /product/orange-50 on the strength of the word "orange".
--
-- WHAT IT DOES NOT TOUCH. The product id, name, prices, stock and its five
-- reviews all stay exactly as they are. `cat` is a filter facet, nothing else
-- keys off it, and /product/cherry-30 is unaffected — so no redirect is needed
-- and no ranking moves.
--
-- Safe to run more than once: it only matches a row still on the old value.

begin;

update public.products
   set cat = 'mgm'
 where id = 'cherry-30'
   and cat = 'tab7oh';

do $$
declare c text; n int;
begin
  select cat into c from public.products where id = 'cherry-30';
  if c is null then
    -- Not an error: a database that never had this product is a valid state,
    -- and failing here would block the rest of a migration replay.
    raise notice 'cherry-30 is not in this database; nothing to do.';
  elsif c <> 'mgm' then
    raise exception 'cherry-30 should be cat=mgm, found %. Rolling back.', c;
  else
    raise notice 'cherry-30 is now cat=mgm';
  end if;

  -- Every category the storefront can render a chip for. A cat with no label in
  -- CATEGORIES (src/lib/products.ts) renders as a raw id; a product whose cat is
  -- not listed there is unreachable from the shop filters entirely, which is the
  -- bug this change exists to fix. Reported rather than enforced, because the
  -- admin panel can legitimately introduce one before the code catches up.
  select count(*) into n from public.products
   where active = true
     and cat not in ('tab7oh','powder','mit','mgm','sr17018');
  if n > 0 then
    raise notice 'WARNING: % active product(s) have a category with no chip in CATEGORIES', n;
  end if;
end $$;

commit;
