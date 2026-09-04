-- Clear the pre-launch test orders, and the customer rows derived from them.
--
-- Paste into the Supabase SQL editor and run it in one go. It runs in a
-- transaction, prints a before/after report through `raise notice`, and rolls
-- itself back if anything it asserts is wrong.
--
-- ⚠️ REVIEWS ARE NOT TOUCHED. The 53 imported Wix reviews and Kyle K's real one
-- are the store's only social proof, they are not linked to orders, and the
-- owner has said explicitly to keep them (2026-09-03). The final assertion fails
-- the whole script if the review count moves, so this file cannot quietly take
-- them.
--
-- ── Why this is not a plain `delete from orders` ──────────────────────────────
--
-- Three things reference an order without a foreign key to clean them up, and
-- every one of them was found the hard way on a previous clear-out (see
-- CLAUDE.md → Open items):
--
--   1. STOCK RESERVATIONS. Stock is reserved at order creation and released only
--      when an order flips to refunded/cancelled. Deleting the row instead
--      strands the reservation: the units are gone from `products.stock` with
--      nothing left that would ever give them back. This script adds them back
--      first, from each order's own `items`, using the same `qty * pack`
--      arithmetic as `unitsFor()` in src/lib/stock.ts.
--   2. `coupon_redemptions` references orders by `order_number`, a plain text
--      column and not a foreign key. Orphaned rows keep counting against
--      per-account discount limits, so a customer who used a code on a deleted
--      test order can never use it again.
--   3. `discount_codes.uses_count` is incremented by `increment_discount_uses`
--      at order time and there is nothing that decrements it, so a deleted order
--      leaves a code with a use behind it that no order can account for.
--
-- `loyalty_points.order_id` is ON DELETE SET NULL, which would leave a live
-- points balance attached to no order at all — so those rows are deleted
-- explicitly rather than orphaned.
--
-- ── Scope ────────────────────────────────────────────────────────────────────
--
-- It clears ALL orders, because the store has not opened and every row in there
-- is a test — including the ones behind the real labels bought while proving the
-- carriers. If that is ever not true, replace the `where true` in the
-- `del` CTE with an explicit `where order_number in (...)` list; everything else
-- in the file follows from that set and needs no other change.

begin;

do $$
declare
  n_orders   int;
  n_paid     int;
  n_coupons  int;
  n_loyalty  int;
  n_reviews_before int;
  n_reviews_after  int;
  n_tracked  int;
begin
  select count(*) into n_orders  from public.orders;
  select count(*) into n_paid    from public.orders where payment_status = 'paid';
  select count(*) into n_coupons from public.coupon_redemptions;
  select count(*) into n_loyalty from public.loyalty_points;
  select count(*) into n_reviews_before from public.reviews;
  select count(*) into n_tracked from public.products where stock is not null;

  raise notice '';
  raise notice '── Before ─────────────────────────────────';
  raise notice '  orders               %', n_orders;
  raise notice '    of which paid      %  (this is what feeds Reports and AOV)', n_paid;
  raise notice '  coupon_redemptions   %', n_coupons;
  raise notice '  loyalty_points rows  %', n_loyalty;
  raise notice '  reviews              %  ← must not change', n_reviews_before;
  raise notice '  products with tracked stock  %', n_tracked;

  if n_orders = 0 then
    raise notice '';
    raise notice 'Nothing to do: orders is already empty.';
    return;
  end if;

  -- 1 ── Give back the stock every surviving reservation still holds.
  --
  -- An order holds its reservation unless it has already been refunded or
  -- cancelled, which is exactly the condition `statusEffects` uses in
  -- src/lib/orderStatus.ts. Re-releasing an already-released order would invent
  -- inventory, which is why the filter is here and not left to a blanket update.
  --
  -- `stock is not null` is the untracked/unlimited case: those products are
  -- never decremented, so they must not be incremented either.
  with held as (
    select o.id, e->>'id' as product_id,
           greatest(0, floor(coalesce((e->>'qty')::numeric, 0)))::int
             * greatest(1, floor(coalesce((e->>'pack')::numeric, 1)))::int as units
    from public.orders o
    cross join lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) e
    where coalesce(o.payment_status, '') not in ('refunded', 'cancelled')
      and coalesce(o.fulfillment_status, '') not in ('refunded', 'cancelled')
  ),
  totals as (
    select product_id, sum(units) as units
    from held
    where product_id is not null and units > 0
    group by product_id
  )
  update public.products p
     set stock = p.stock + t.units
    from totals t
   where p.id = t.product_id
     and p.stock is not null;

  raise notice '';
  raise notice 'Stock returned for every order that still held a reservation.';

  -- 2 ── Loyalty rows tied to these orders, deleted rather than orphaned.
  --      Rows NOT tied to an order (signup, review, referral, manual grants)
  --      are deliberately left alone and reported at the end.
  delete from public.loyalty_points
   where order_id in (select id from public.orders);

  -- 3 ── Coupon redemptions, and the use counts they represent.
  --      Order matters: the counts are derived from the rows being deleted, so
  --      decrement first.
  update public.discount_codes d
     set uses_count = greatest(0, d.uses_count - r.n)
    from (
      select code, count(*) as n
      from public.coupon_redemptions
      where order_number in (select order_number from public.orders)
      group by code
    ) r
   where lower(d.code) = lower(r.code);

  delete from public.coupon_redemptions
   where order_number in (select order_number from public.orders);

  -- 4 ── The orders themselves.
  delete from public.orders where true;

  -- 5 ── Report, and refuse to commit if the reviews moved.
  select count(*) into n_reviews_after from public.reviews;
  select count(*) into n_loyalty from public.loyalty_points;

  select count(*) into n_coupons from public.coupon_redemptions;

  raise notice '';
  raise notice '── After ──────────────────────────────────';
  raise notice '  orders               %', (select count(*) from public.orders);
  raise notice '  coupon_redemptions   %', n_coupons;
  raise notice '  loyalty_points rows  %  (kept: signup / review / referral / manual)', n_loyalty;
  raise notice '  reviews              %', n_reviews_after;

  -- Any redemption left once every order is gone is an orphan by definition,
  -- and an orphan still counts against that customer's per-account limit for
  -- that code — so the person can never use it again, with nothing on any screen
  -- to explain why. Reported rather than deleted: a row here may predate the
  -- tests, and silently clearing a real redemption hands a used code back.
  if n_coupons > 0 then
    raise notice '';
    raise notice '  ⚠️  % coupon_redemptions row(s) remain with no order behind them.', n_coupons;
    raise notice '      They still count against per-account discount limits. Review with:';
    raise notice '        select code, email, order_number, created_at from public.coupon_redemptions order by created_at;';
  end if;

  if n_reviews_after <> n_reviews_before then
    raise exception 'Review count changed from % to %. Rolling back — reviews must survive this script.',
      n_reviews_before, n_reviews_after;
  end if;

  raise notice '';
  raise notice 'Reviews intact. Commit to keep these changes.';
end $$;

commit;

-- ── What this does NOT do, and has to be done by hand ────────────────────────
--
-- **Test CUSTOMERS.** /admin → Customers has no delete on purpose: a row there
-- is *derived*, either from an auth user or simply from an address that has
-- ordered. So deleting the orders above already removes every customer who only
-- existed because of a test order — check the Customers tab and most of them
-- will be gone.
--
-- What remains is any real Supabase Auth account created while testing. Those
-- must go through **Supabase → Authentication → Users → Delete user**, not
-- through SQL: `auth.users` is Supabase's own table with its own triggers and
-- related rows in the auth schema, and deleting from it directly is how you get
-- an account that half-exists. Deleting the auth user cascades to
-- `saved_products` (which has an ON DELETE CASCADE on the user).
--
-- Then check two tables that are NOT keyed to orders or accounts:
--
--   select email, subscribed_at from public.subscribers order by subscribed_at;
--   select id, email, type, created_at from public.inquiries order by created_at;
--
-- Delete test rows from those by hand — they are your own addresses from
-- exercising the newsletter box and the contact form, and no rule can tell them
-- from a real signup.
--
-- Finally, if any test order had a label bought against it, that postage is real
-- money and is refundable only until the parcel is scanned. Deleting the order
-- row deletes the `label_txn` that a refund needs, so **cancel the label first**
-- (/admin → the order → cancel) and only then run this script. As of
-- 2026-09-03 that applies to at least the Purolator test, ORD-MTH1AXLP.
