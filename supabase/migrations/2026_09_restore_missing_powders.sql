-- The two powders that never landed (2026-09-06).
--
-- `2026_09_products_from_wix_powders.sql` inserts eight powders and was reported
-- as run successfully. Six are in the database; `powder-7oh-90` and
-- `powder-7oh-fullspectrum-65` are absent entirely — not switched off, not
-- there. Whether that run was partial or the rows were removed afterwards is not
-- recoverable from here, so this restores them rather than trying to explain it.
--
-- 🔴 THEY GO IN INACTIVE, and that is a deliberate departure from the original
-- migration, which inserts `active = true`.
--
-- The owner has switched off three other powders on purpose — powder-7oh-93,
-- powder-mit-95 and powder-7oh-83 — so the powder range is being trimmed.
-- Inserting two MORE powders straight onto the storefront would quietly work
-- against that decision, and putting a product in front of customers is not
-- something a data-repair migration should decide. Inactive means the row, the
-- id and the page exist; one tick in /admin → Products makes either of them
-- live.
--
-- Everything else — prices, pack ladders, the `unit` scaling, copy — is copied
-- verbatim from the original migration, so ticking one on gives exactly the
-- product that file describes.
--
-- ⚠️ Quantities are in TENTHS OF A GRAM (`unit` = {"label":"g","per":10}), so
-- pack 5 is 0.5 g and pack 100 is 10 g. See the catalogue section of CLAUDE.md
-- before touching these numbers.
--
-- Safe to run more than once: guarded on the id not existing, so it will not
-- reactivate or overwrite a row that is already there.

begin;

insert into public.products
  (id, name, sub, cat, strength, tone, price, count, mg, purity, form,
   rating, reviews, blurb, use_note, serving, img, batch, active, sort_order,
   pack_prices, unit, stock)
select * from (values
  (
    'powder-7oh-90', '90% pure 7OH powder', 'High purity',
    'powder', 'powder', 't5', 12::numeric,
    'Sold by weight · from 0.1 g', 'By weight', '90% pure', 'Loose powder',
    0::numeric, 0,
    'Research-grade 7-hydroxymitragynine powder at 90% purity. Similar in appearance to the 93% but an entirely separate batch, with its own lab report.',
    'Analytical & research use only', 'Not for human consumption',
    null, '7OH-P-90', false, 20,
    '{"1": 12, "5": 60, "10": 115, "20": 225, "30": 330, "50": 530, "100": 1000}'::jsonb,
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
    null, '7OH-P-FS65', false, 23,
    '{"1": 9, "5": 45, "10": 85, "20": 165, "30": 240, "50": 385, "100": 735}'::jsonb,
    '{"label":"g","per":10}'::jsonb,
    null::int
  )
) as v(id, name, sub, cat, strength, tone, price, count, mg, purity, form,
       rating, reviews, blurb, use_note, serving, img, batch, active, sort_order,
       pack_prices, unit, stock)
where not exists (select 1 from public.products p where p.id = v.id);

do $$
declare present int; live int;
begin
  select count(*) into present from public.products
   where id in ('powder-7oh-90', 'powder-7oh-fullspectrum-65');
  if present <> 2 then
    raise exception 'Expected both powders to exist, found %. Rolling back.', present;
  end if;

  select count(*) into live from public.products
   where id in ('powder-7oh-90', 'powder-7oh-fullspectrum-65') and active;
  raise notice 'Both powders present. % of 2 are live on the storefront.', live;
  if live = 0 then
    raise notice 'Both are INACTIVE by design — tick "Show on website" in /admin to sell either.';
  end if;

  select count(*) into live from public.products where active;
  raise notice 'Active products in the catalogue: %', live;
end $$;

commit;
