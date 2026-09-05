-- The four tablet products the new store was missing, from the Wix catalogue
-- export (2026-09-05).
--
-- 🔴 WHY SQL AND NOT products.ts. `/api/products` serves database rows whenever
-- it can reach them; `src/lib/products.ts` is only the outage fallback. A
-- product added to the file alone does NOT appear on the site. Both are updated
-- in the same change so the fallback matches what customers actually see.
--
-- WHAT IS HERE AND WHAT IS NOT. Twelve products were missing. These are the four
-- sold by the tablet, whose quantities (1/3/5/10/20/30/50/100/200) are the pack
-- ladder this store already supports. The eight POWDERS are sold by the gram
-- with fractional sizes (.1 g, .5 g) that `cleanPackPrices()` drops outright —
-- it requires a whole quantity — and would render as "3-pack" rather than
-- "3 grams". They need a unit concept first and are deliberately not in here.
--
-- PRICES ARE THE REAL LADDERS from the export, not a percentage table. The same
-- reasoning as 2026_08_pack_prices.sql: the discounts are hand-set per band and
-- no single table reproduces them.
--
-- ⚠️ Grape is the one with money attached: `/product-page/buy-7oh-canada-15mg-
-- tablet-grape` carried **2402 impressions and 73 clicks**, the largest single
-- entry in the Search Console export, and until now it redirected to /shop
-- because the product did not exist. redirects.ts is updated in the same commit.
--
-- ⚠️ SR17018 IS A DIFFERENT COMPOUND from 7OH and from mitragynine. It gets
-- `cat = 'sr17018'` rather than being filed under 7OH tablets — the same care
-- redirects.ts already takes in refusing to send `50mg-sr17018-tablet-orange`
-- to `/product/orange-50` on the strength of the word "orange".
--
-- Safe to run more than once: every insert guards on the id not existing, and
-- nothing here updates a row that is already present, so a price edited in
-- /admin afterwards is not stomped by a re-run.

begin;

insert into public.products
  (id, name, sub, cat, strength, tone, price, count, mg, purity, form,
   rating, reviews, blurb, use, serving, img, batch, active, sort_order, pack_prices)
select * from (values
  (
    'grape-15',
    '15 mg 7OH Tablet - Grape',
    'Lowest strength',
    'tab7oh', 's15', 't3',
    3::numeric,
    'Single tablet · 15 mg 7OH',
    '15 mg', 'Lab-tested', 'Pressed tablet',
    0::numeric, 0,
    'A calibrated 15 mg 7-hydroxymitragynine reference tablet in a Grape profile. Research-grade and lab-tested for consistent, reproducible alkaloid content batch to batch.',
    'Analytical & research use only',
    'Not for human consumption',
    '/products/grape-15.webp',
    '7OH-2501-GR',
    true, 15,
    '{"1":3,"3":8.5,"5":14,"10":27.5,"20":52.5,"30":77.5,"50":128,"100":250,"200":450}'::jsonb
  ),
  (
    'fullspectrum-lemonade-15',
    '15 mg 7OH "Full Spectrum" Tablet - Strawberry Lemonade',
    'Full spectrum',
    'tab7oh', 's15', 't6',
    3::numeric,
    'Single tablet · 15 mg 7OH',
    '15 mg', 'Lab-tested', 'Pressed tablet',
    0::numeric, 0,
    'A 15 mg "Full Spectrum" tablet in a Strawberry Lemonade profile, pressed from our 65% full-spectrum powder for a higher secondary-alkaloid content than the isolate tablets.',
    'Analytical & research use only',
    'Not for human consumption',
    '/products/fullspectrum-mint-15.webp',
    '7OH-2505-SL',
    true, 16,
    '{"1":3,"3":8.5,"5":14,"10":27.5,"20":52.5,"30":77.5,"50":128,"100":250,"200":450}'::jsonb
  ),
  (
    'mixed-berry-30',
    '30 mg 7OH Tablet - Mixed Berry',
    'Mid strength',
    'tab7oh', 's30', 't2',
    6::numeric,
    'Single tablet · 30 mg 7OH',
    '30 mg', 'Lab-tested', 'Pressed tablet',
    0::numeric, 0,
    'A 30 mg 7-hydroxymitragynine reference tablet in a Mixed Berry profile, pressed from our 93% 7OH powder. Lab-tested for reproducible alkaloid content batch to batch.',
    'Analytical & research use only',
    'Not for human consumption',
    '/products/ice-berry-30.webp',
    '7OH-2505-MB',
    true, 17,
    '{"1":6,"3":17,"5":28,"10":55,"20":105,"30":155,"50":250,"100":450}'::jsonb
  ),
  (
    'sr17018-orange-50',
    '50 mg SR17018 Tablet - Orange',
    'Different compound',
    'sr17018', 's50', 't4',
    6::numeric,
    'Single tablet · 50 mg SR17018',
    '50 mg', '99% pure', 'Pressed tablet',
    0::numeric, 0,
    'A 50 mg SR17018 reference tablet in an Orange profile. SR17018 is a distinct compound from 7-hydroxymitragynine and from mitragynine — it is not a 7OH product and should not be treated as one.',
    'Analytical & research use only',
    'Not for human consumption',
    '/products/orange-50.webp',
    'SR-2505-OR',
    true, 18,
    '{"1":6,"3":17,"5":28,"10":55,"20":105,"30":155,"50":250,"100":450}'::jsonb
  )
) as v(id, name, sub, cat, strength, tone, price, count, mg, purity, form,
       rating, reviews, blurb, use, serving, img, batch, active, sort_order, pack_prices)
where not exists (select 1 from public.products p where p.id = v.id);

do $$
declare n int;
begin
  select count(*) into n from public.products
   where id in ('grape-15','fullspectrum-lemonade-15','mixed-berry-30','sr17018-orange-50');
  raise notice 'Tablet products present after this run: % of 4', n;
  if n <> 4 then
    raise exception 'Expected all four products to exist, found %. Rolling back.', n;
  end if;
end $$;

commit;

-- ── After running this ────────────────────────────────────────────────────────
--
-- 1. **Upload real photos** in /admin → Products → Edit → Product image. Three
--    of these reuse an existing photograph as a placeholder because the repo has
--    no image for them: Strawberry Lemonade borrows the Mint full-spectrum shot,
--    Mixed Berry borrows Ice Berry's, and the SR17018 tablet borrows Orange's.
--    ⚠️ That last one is the one to fix first — an SR17018 tablet showing a 7OH
--    tablet's photograph is exactly the compound confusion this file is careful
--    about everywhere else.
-- 2. **Set stock** if any of these are tracked. They insert with no `stock`,
--    which means untracked/unlimited.
-- 3. Check the ladders on the product pages against the old site before
--    advertising them.
