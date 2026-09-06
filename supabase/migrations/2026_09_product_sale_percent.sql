-- Percentage sales, per product (2026-09-06).
--
-- The owner's request, via the client: "a way of applying a percentage discount
-- to any product easily, so if I just want to put something on 15% sale I can
-- just punch that in and it would automatically change all the pack prices
-- without anyone having to apply a discount code".
--
-- 🔴 THIS COLUMN DOES NOT REWRITE ANY PRICE, AND THAT IS THE DESIGN.
-- `pack_prices` keeps the regular ladder untouched; `packPrice()` in
-- src/lib/products.ts takes the percentage off at read time, on the way to both
-- the tile and the order total. So:
--   * ending a sale restores every price to the cent, because nothing moved;
--   * the strikethrough is the real regular price rather than a number typed in
--     beside the sale;
--   * and the discount is server-authoritative for free — it lives in the same
--     function checkout already recomputes every order from, so a client cannot
--     ask for a sale that is not on.
-- The obvious alternative — multiply the stored ladder and save it back — is a
-- one-way door: the regular prices are gone, "end the sale" has to divide by
-- 0.85, and that lands a cent out on about half the tiers with no original left
-- to check against.
--
-- 🔴 CAPPED AT 90, IN THE DATABASE AS WELL AS IN THE APP. 100 means free: the
-- order goes through at $0, stock is reserved, a label is bought and the parcel
-- ships for nothing. It is also exactly what a slipped decimal or a pasted
-- "100" produces, and a $0.00 price tile reads as a rendering fault rather than
-- as a price, so nobody reports it. The check constraint is the layer that
-- holds when a value arrives from somewhere other than the admin form.
--
-- NULL and 0 both mean "no sale" and are treated identically by the app, so a
-- row written before this column existed needs no backfill.
--
-- Safe to run more than once.

begin;

alter table public.products
  add column if not exists sale_percent numeric(4,1) not null default 0;

-- Named so a second run can find it; dropped and recreated rather than guarded,
-- because a constraint that exists with the WRONG bounds is the failure worth
-- ruling out, and `if not exists` cannot tell the two apart.
alter table public.products drop constraint if exists products_sale_percent_check;
alter table public.products
  add constraint products_sale_percent_check
  check (sale_percent >= 0 and sale_percent <= 90);

do $$
declare on_sale int; worst numeric;
begin
  select count(*), coalesce(max(sale_percent), 0)
    into on_sale, worst
    from public.products where sale_percent > 0;

  -- `%%` is a LITERAL percent sign in RAISE, not a placeholder — writing the
  -- two together swallowed the argument and failed with "too many parameters
  -- specified for RAISE", which is a compile error for the whole DO block. So
  -- the migration would have aborted on its very first run, after the ALTER,
  -- inside the transaction: nothing applied, and the reason a line below the
  -- part anyone reads. Found by replaying against a scratch Postgres; reading
  -- it twice did not.
  raise notice 'sale_percent ready. % product(s) currently on sale, largest % percent.', on_sale, worst;
  if on_sale = 0 then
    raise notice 'Nothing is on sale, which is the expected state right after this runs.';
    raise notice 'Set one in /admin -> Products -> Edit -> "Sale %%". Blank or 0 ends it.';
  end if;

  -- A sale is invisible on a product customers cannot see, and someone setting
  -- one on a hidden row has almost certainly picked the wrong product.
  select count(*) into on_sale
    from public.products where sale_percent > 0 and not active;
  if on_sale > 0 then
    raise notice 'WARNING: % product(s) are on sale but switched OFF, so nobody can buy them.', on_sale;
  end if;
end $$;

commit;
