-- Retire the Stripe payment method.
-- The Stripe checkout route, webhook, and verify endpoint have been deleted, so
-- nothing can write payment_method = 'stripe' any more. The crypto fix migration
-- had kept 'stripe' and 'debit' in the check constraint as legacy values; drop
-- them so the constraint states the only three methods the storefront actually
-- offers, and a stray write fails loudly instead of being accepted.
--
-- Verified safe before writing this: every order in the live table is either
-- 'etransfer' or 'card' — no row uses 'stripe' or 'debit', so tightening the
-- constraint can't invalidate existing data.
--
-- The orders.stripe_session_id / stripe_payment_intent columns are deliberately
-- left in place: dropping columns is irreversible and they cost nothing empty.
-- Safe to run multiple times.

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders
  add constraint orders_payment_method_check
  check (payment_method = any (array['card', 'etransfer', 'crypto']));
