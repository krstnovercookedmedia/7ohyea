-- Loyalty points — referral clawback.
-- A referral bonus is credited to the *referrer's* account, not the buyer's, so
-- it can't be undone by the buyer-side 'reverse' row: the unique
-- (order_id, type) index allows only one row per type per order, and that row
-- already belongs to the buyer. Add a distinct 'reverse_referral' type so a
-- refunded/cancelled order can negate the referrer's bonus too, while keeping
-- the same (order_id, type) idempotency.
-- Safe to run multiple times.

alter table public.loyalty_points drop constraint if exists loyalty_points_type_check;
alter table public.loyalty_points
  add constraint loyalty_points_type_check
  check (type in (
    'earn', 'redeem', 'reverse', 'reverse_referral',
    'signup', 'referral', 'review', 'adjust', 'expire'
  ));
