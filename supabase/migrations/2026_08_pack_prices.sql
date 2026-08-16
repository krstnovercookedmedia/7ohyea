-- Real multi-pack pricing, from the Wix catalogue export.
--
-- WHAT WAS WRONG. packPrice() charged qty x the single price, because PACK_TIERS
-- carried `off: 0` on every tier. The old site's actual prices are steeply
-- discounted at volume, so every multi-pack was overcharged — a 100-pack of Blue
-- Raspberry rang up at $600 against a real price of $450, and 100 Spearmint at
-- $1400 against $1100. The single prices were all correct; only the multiples
-- were wrong.
--
-- WHY A PER-PRODUCT LADDER AND NOT A DISCOUNT TABLE. There is no one table. The
-- export has SIX distinct ladders across the tablet range:
--   $6  30 mg   3:5.56%  10:8.33%  50:16.67%  100:25%
--   $9  50 mg   3:11.11% 10:11.11% 50:16.67%  100:22.22%
--   $3  15 mg   3:5.56%  10:8.33%  50:14.67%  100:16.67%  200:25%
--   $2.40 Lemon 3:5.56%  10:8.33%  50:15%     100:16.67%  200:25%
--   $3.50 Mint  3:7.14%  10:11.43% 50:17.14%  100:18.57%  200:26.43%
--   $14 Spearmint 3:4.76% 5:8.57%  50:14.29%  100:21.43%
-- The prices are hand-set per band, not derived. A single percentage table would
-- mis-price most of the catalogue by a few dollars per order.
--
-- WHY THE DATABASE AND NOT products.ts. /api/products serves database rows
-- whenever it can reach them and the static catalogue is only the fallback, so a
-- price in the file would not be the price charged. It is also what makes the
-- ladder editable from /admin instead of by deploy.
--
-- The pack sizes come from the ladder's own keys, so a product with no 200-pack
-- stops offering one — five of the thirteen only go to 100.
--
-- SAFETY. cleanPackPrices() in src/lib/products.ts drops any entry that is not a
-- positive finite price under a whole quantity, and packPrice() then falls back
-- to qty x price, which cannot undercharge. That matters more for a discount
-- than for a single price: a discount is *meant* to be below qty x price, so
-- there is no upper bound to sanity-check it against.
--
-- Safe to run more than once.

alter table public.products add column if not exists pack_prices     jsonb;
alter table public.products add column if not exists pack_compare_at jsonb;

update public.products p
   set pack_prices     = v.prices,
       pack_compare_at = v.was
  from (values
  ('lime-30',
   '{"1": 6, "3": 17, "5": 28, "10": 55, "20": 105, "30": 155, "50": 250, "100": 450}'::jsonb,
   '{"1": 7, "3": 21, "5": 35, "10": 70, "20": 140, "30": 210, "50": 350, "100": 700}'::jsonb),
  ('fruit-punch-50',
   '{"1": 9, "3": 24, "5": 40, "10": 80, "20": 155, "30": 230, "50": 375, "100": 700}'::jsonb,
   '{"1": 10, "3": 30, "5": 50, "10": 100, "20": 200, "30": 300, "50": 500, "100": 1000}'::jsonb),
  ('blue-razz-30',
   '{"1": 6, "3": 17, "5": 28, "10": 55, "20": 105, "30": 155, "50": 250, "100": 450}'::jsonb,
   '{"1": 7, "3": 21, "5": 35, "10": 70, "20": 140, "30": 210, "50": 350, "100": 700}'::jsonb),
  ('orange-50',
   '{"1": 9, "3": 24, "5": 40, "10": 80, "20": 155, "30": 230, "50": 375, "100": 700}'::jsonb,
   '{"1": 10, "3": 30, "5": 50, "10": 100, "20": 200, "30": 300, "50": 500, "100": 1000}'::jsonb),
  ('strawberry-lime-30',
   '{"1": 6, "3": 17, "5": 28, "10": 55, "20": 105, "30": 155, "50": 250, "100": 450}'::jsonb,
   '{"1": 7, "3": 21, "5": 35, "10": 70, "20": 140, "30": 210, "50": 350, "100": 700}'::jsonb),
  ('berry-cherry-15',
   '{"1": 3, "3": 8.5, "5": 14, "10": 27.5, "20": 52.5, "30": 77.5, "50": 128, "100": 250, "200": 450}'::jsonb,
   '{"1": 3.5, "3": 10.5, "5": 17.5, "10": 35, "20": 70, "30": 105, "50": 175, "100": 350, "200": 700}'::jsonb),
  ('lemon-mit-100',
   '{"1": 2.4, "3": 6.8, "5": 11.2, "10": 22, "20": 42, "30": 62, "50": 102, "100": 200, "200": 360}'::jsonb,
   '{"1": 3.5, "3": 10.5, "5": 17.5, "10": 35, "20": 70, "30": 105, "50": 175, "100": 350, "200": 700}'::jsonb),
  ('fullspectrum-mint-15',
   '{"1": 3.5, "3": 9.75, "5": 16, "10": 31, "20": 60, "30": 88, "50": 145, "100": 285, "200": 515}'::jsonb,
   '{"1": 4, "3": 12, "5": 20, "10": 40, "20": 80, "30": 120, "50": 200, "100": 400, "200": 800}'::jsonb),
  ('mojito-15',
   '{"1": 3, "3": 8.5, "5": 14, "10": 27.5, "20": 52.5, "30": 77.5, "50": 128, "100": 250, "200": 450}'::jsonb,
   '{"1": 3.5, "3": 10.5, "5": 17.5, "10": 35, "20": 70, "30": 105, "50": 175, "100": 350, "200": 700}'::jsonb),
  ('ice-berry-30',
   '{"1": 6, "3": 17, "5": 28, "10": 55, "20": 105, "30": 155, "50": 250, "100": 450}'::jsonb,
   '{"1": 7, "3": 21, "5": 35, "10": 70, "20": 140, "30": 210, "50": 350, "100": 700}'::jsonb),
  ('cherry-30',
   '{"1": 9, "3": 24, "5": 40, "10": 80, "20": 155, "30": 230, "50": 375, "100": 700}'::jsonb,
   '{"1": 10, "3": 30, "5": 50, "10": 100, "20": 200, "30": 300, "50": 500, "100": 1000}'::jsonb),
  ('wild-berry-50',
   '{"1": 9, "3": 24, "5": 40, "10": 80, "20": 155, "30": 230, "50": 375, "100": 700}'::jsonb,
   '{"1": 10, "3": 30, "5": 50, "10": 100, "20": 200, "30": 300, "50": 500, "100": 1000}'::jsonb),
  ('spearmint-80',
   '{"1": 14, "3": 40, "5": 64, "10": 125, "20": 248, "30": 368, "50": 600, "100": 1100}'::jsonb,
   '{"1": 16, "3": 48, "5": 80, "10": 160, "20": 320, "30": 480, "50": 800, "100": 1600}'::jsonb)
) as v(id, prices, was)
 where p.id = v.id
   and (p.pack_prices is distinct from v.prices or p.pack_compare_at is distinct from v.was);

-- Check: thirteen rows, and the single price in each ladder agreeing with the
-- product's own `price` column — if those ever disagree the product page shows
-- one number and the tile another.
--
--   select id, price, (pack_prices->>'1')::numeric
--     from public.products
--    where pack_prices is not null and (pack_prices->>'1')::numeric <> price;
--   -- expect zero rows
