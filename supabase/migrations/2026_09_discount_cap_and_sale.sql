-- Two bounds on what a discount code can cost.
--
-- max_discount: a hard ceiling in dollars on the saving. A percentage code has
-- no natural worst case - 15% is $4.50 on a three-pack and $420 on a $2,800
-- order of Spearmint, the same tick either way, with nothing warning anybody.
--
-- exclude_sale: stop the code stacking on a product that is already reduced.
-- packPrice applies products.sale_percent first and the code then takes its cut
-- of the reduced figure, so a 15% code on a 20% sale is 32% off and no screen
-- adds those together.
--
-- Both are OPT-IN. NULL max_discount means no ceiling and exclude_sale defaults
-- to false, which is exactly how every existing code behaves today.
--
-- Safe to run more than once.

alter table public.discount_codes
  add column if not exists max_discount numeric,
  add column if not exists exclude_sale boolean not null default false;

comment on column public.discount_codes.max_discount is
  'Hard ceiling in dollars on the saving. NULL = no ceiling.';
comment on column public.discount_codes.exclude_sale is
  'When true, lines whose product has an active sale_percent are not discounted by this code.';

do $$
declare
  capped int;
  nostack int;
begin
  select count(*) into capped from public.discount_codes where max_discount is not null;
  select count(*) into nostack from public.discount_codes where exclude_sale;
  raise notice 'discount_codes: % code(s) have a maximum discount, % refuse to stack on a sale', capped, nostack;
  raise notice 'every other code is unchanged - no ceiling, stacking allowed';
end $$;
