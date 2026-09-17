-- Restrict a discount code to particular products.
--
-- MOJITO15 - named after one product - was taking its percentage off the whole
-- order, because there was no way for a code to be about anything narrower.
-- Reported 2026-09-17 off a $139 order of Fruit Punch tablets.
--
-- NULL or an empty array means "every product", which is what every existing
-- code gets, so nothing that works today changes. Same nullable-means-
-- unrestricted shape as max_uses and expires_at.
--
-- Safe to run more than once.

alter table public.discount_codes
  add column if not exists product_ids text[];

comment on column public.discount_codes.product_ids is
  'Product ids this code may discount. NULL or empty = the whole order. The saving is computed on the matching lines only.';

do $$
declare
  scoped int;
begin
  select count(*) into scoped
  from public.discount_codes
  where product_ids is not null and array_length(product_ids, 1) > 0;

  raise notice 'discount_codes.product_ids is present; % code(s) are currently restricted to specific products', scoped;
  raise notice 'every other code still applies to the whole order, exactly as before';
end $$;
