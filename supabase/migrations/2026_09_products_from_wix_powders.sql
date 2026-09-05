-- The eight powder products, from the Wix catalogue export (2026-09-05).
--
-- 🔴 QUANTITIES ARE IN TENTHS OF A GRAM. `pack_prices` is keyed `5` for 0.5 g,
-- `10` for 1 g, `500` for 50 g, and the new `unit` column ({"label":"g",
-- "per":10}) tells the storefront to divide by 10 when labelling.
--
-- WHY, rather than storing 0.5 directly: `pack` is not only a display value. It
-- feeds `unitsFor()` and the stock reservation RPC, and `cleanPackPrices()`
-- requires a whole quantity for that reason — a fractional pack would corrupt
-- inventory arithmetic. Scaling keeps every quantity an integer while still
-- selling a half gram. The largest size, 50 g, is 500, inside the 1000 cap the
-- order schema and cleanPackPrices both enforce.
--
-- REQUIRES `2026_09_product_unit.sql` (the `unit` column) to have run first.
--
-- ⚠️ THE 83% POWDER INSERTS WITH stock = 0. Its own Wix description reads
-- "*Out of stock*, restock date currently unknown". Listing it as available
-- would take money for something that cannot ship. Set a real number in /admin
-- when it is back.
--
-- ⚠️ ONLY THE 93% POWDER HAS A PHOTOGRAPH. Every other powder inserts with
-- img = NULL and renders the neutral placeholder tile, because the repo has no
-- picture of them. An earlier draft borrowed the 93% shot for the 90% and even
-- for the SR17018 powder — a different compound entirely. A missing photo says
-- "no photo"; a borrowed one asserts something false. Upload the real shots in
-- /admin → Products → Edit.
--
-- Prices are the real ladders from the export, not a percentage table — same
-- reasoning as 2026_08_pack_prices.sql.
--
-- Safe to run more than once: guarded on the id not existing, and it never
-- updates a row that is already there, so a price edited in /admin survives.

begin;

insert into public.products
  (id, name, sub, cat, strength, tone, price, count, mg, purity, form,
   rating, reviews, blurb, use_note, serving, img, batch, active, sort_order,
   pack_prices, unit, stock)
select * from (values
  (
    'powder-7oh-93', '93% pure 7OH powder', 'Highest purity',
    'powder', 'powder', 't5', 13::numeric,
    'Sold by weight · from 0.5 g', 'By weight', '93% pure', 'Loose powder',
    0::numeric, 0,
    'Research-grade 7-hydroxymitragynine powder testing at roughly 93% purity across two samples (90.2-96.5% 7OH content). Lab reports available on request.',
    'Analytical & research use only', 'Not for human consumption',
    '/products/powder-7oh-93.webp', '7OH-P-93', true, 19,
    '{"5": 65, "10": 120, "20": 235, "30": 340, "50": 550, "100": 1050}'::jsonb,
    '{"label":"g","per":10}'::jsonb,
    null::int
  ),
  (
    'powder-7oh-90', '90% pure 7OH powder', 'High purity',
    'powder', 'powder', 't5', 12::numeric,
    'Sold by weight · from 0.1 g', 'By weight', '90% pure', 'Loose powder',
    0::numeric, 0,
    'Research-grade 7-hydroxymitragynine powder at 90% purity. Similar in appearance to the 93% but an entirely separate batch, with its own lab report.',
    'Analytical & research use only', 'Not for human consumption',
    null, '7OH-P-90', true, 20,
    '{"1": 12, "5": 60, "10": 115, "20": 225, "30": 330, "50": 530, "100": 1000}'::jsonb,
    '{"label":"g","per":10}'::jsonb,
    null::int
  ),
  (
    'powder-7oh-83', '83% pure 7OH powder', 'Currently unavailable',
    'powder', 'powder', 't5', 11::numeric,
    'Sold by weight · from 0.5 g', 'By weight', '83% pure', 'Loose powder',
    0::numeric, 0,
    'Research-grade 7-hydroxymitragynine powder at 83% purity. Lab reports available on request.',
    'Analytical & research use only', 'Not for human consumption',
    null, '7OH-P-83', true, 21,
    '{"5": 55, "10": 106, "20": 210, "30": 305, "50": 490, "100": 935}'::jsonb,
    '{"label":"g","per":10}'::jsonb,
    0::int
  ),
  (
    'powder-7oh-81', '81% pure 7OH powder', 'Research grade',
    'powder', 'powder', 't5', 10::numeric,
    'Sold by weight · from 0.5 g', 'By weight', '81% pure', 'Loose powder',
    0::numeric, 0,
    'A fresh batch of 7-hydroxymitragynine powder from the same supplier as the previous 77%, testing at 81% pure and noticeably less bitter than that batch.',
    'Analytical & research use only', 'Not for human consumption',
    null, '7OH-P-81', true, 22,
    '{"5": 50, "10": 97, "20": 190, "30": 275, "50": 445, "100": 850}'::jsonb,
    '{"label":"g","per":10}'::jsonb,
    null::int
  ),
  (
    'powder-7oh-fullspectrum-65', '65% pure 7OH "Full Spectrum" powder', 'Full spectrum',
    'powder', 'powder', 't5', 9::numeric,
    'Sold by weight · from 0.1 g', 'By weight', '65% pure', 'Loose powder',
    0::numeric, 0,
    'A 65% pure 7-hydroxymitragynine "Full Spectrum" powder with high secondary-alkaloid content, for a broader alkaloid profile than the isolates.',
    'Analytical & research use only', 'Not for human consumption',
    null, '7OH-P-FS65', true, 23,
    '{"1": 9, "5": 45, "10": 85, "20": 165, "30": 240, "50": 385, "100": 735}'::jsonb,
    '{"label":"g","per":10}'::jsonb,
    null::int
  ),
  (
    'powder-mit-95', '95% pure Mitragynine powder', 'Highest purity',
    'mit', 'powder', 't5', 2.7::numeric,
    'Sold by weight · from 0.5 g', 'By weight', '95% pure', 'Loose powder',
    0::numeric, 0,
    'Mitragynine powder at 95% purity with 99% total alkaloid content. Lab report available on request. Not a beginner product — an accurate analytical balance is required to work with it.',
    'Analytical & research use only', 'Not for human consumption',
    null, 'MIT-P-95', true, 24,
    '{"5": 13.5, "10": 24, "20": 46, "30": 67, "50": 103, "100": 195}'::jsonb,
    '{"label":"g","per":10}'::jsonb,
    null::int
  ),
  (
    'powder-mit-fullspectrum-43', '43% pure Mitragynine "Full Spectrum" powder', 'Full spectrum',
    'mit', 'powder', 't5', 1.35::numeric,
    'Sold by weight · from 0.5 g', 'By weight', '43.5% pure', 'Loose powder',
    0::numeric, 0,
    'Mitragynine powder at 43.5% purity with 85.9% total alkaloid content, blended from three separate batches. Lab reports available on request.',
    'Analytical & research use only', 'Not for human consumption',
    null, 'MIT-P-FS43', true, 25,
    '{"5": 6.75, "10": 12, "20": 23, "30": 33.5, "50": 51.5, "100": 97.5, "200": 190, "500": 420}'::jsonb,
    '{"label":"g","per":10}'::jsonb,
    null::int
  ),
  (
    'powder-sr17018-99', '99% Pure SR17018 Powder', 'Different compound',
    'sr17018', 'powder', 't5', 9.6::numeric,
    'Sold by weight · from 0.5 g', 'By weight', '99% pure', 'Loose powder',
    0::numeric, 0,
    'SR17018 powder at 99% purity. SR17018 is a distinct compound from 7-hydroxymitragynine and from mitragynine, and is not a 7OH product.',
    'Analytical & research use only', 'Not for human consumption',
    null, 'SR-P-99', true, 26,
    '{"5": 48, "10": 93, "20": 180, "30": 260, "50": 420, "100": 780}'::jsonb,
    '{"label":"g","per":10}'::jsonb,
    null::int
  )
) as v(id, name, sub, cat, strength, tone, price, count, mg, purity, form,
       rating, reviews, blurb, use_note, serving, img, batch, active, sort_order,
       pack_prices, unit, stock)
where not exists (select 1 from public.products p where p.id = v.id);

do $$
declare n int; bad int;
begin
  select count(*) into n from public.products where unit is not null;
  raise notice 'Products sold by weight: %', n;
  if n < 8 then raise exception 'Expected at least 8 powders, found %. Rolling back.', n; end if;

  -- Every ladder key must be a whole number, or the storefront drops that size
  -- silently and it disappears from the picker with nothing to explain it.
  select count(*) into bad from public.products p, jsonb_object_keys(p.pack_prices) k
   where p.unit is not null and k !~ '^[0-9]+$';
  if bad > 0 then raise exception '% ladder keys are not whole numbers. Rolling back.', bad; end if;
end $$;

commit;
