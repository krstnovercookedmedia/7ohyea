-- `products.unit` — how to display a quantity for something not sold by the item.
--
-- The powders are sold by weight in sizes including 0.1 g and 0.5 g. The
-- quantity itself must stay a WHOLE number, because `pack` feeds unitsFor() and
-- the stock reservation RPC where a fraction would corrupt the arithmetic — so
-- the ladder is keyed in a scaled base unit and only the label divides.
--
-- {"label": "g", "per": 10} means the keys are tenths of a gram: 5 is 0.5 g,
-- 500 is 50 g. NULL means the product is sold by the item and quantities read as
-- packs, which is every tablet — so this column changes nothing for them.
--
-- Read by packTierLabel() and smallestPackFor() in src/lib/products.ts, both of
-- which sanity-check `per` before dividing, because this value arrives from a
-- database row.
--
-- Safe to run more than once.

alter table public.products add column if not exists unit jsonb;

comment on column public.products.unit is
  'Display unit for products not sold by the item: {"label":"g","per":10} means pack_prices keys are tenths of a gram. NULL = sold by the item.';
