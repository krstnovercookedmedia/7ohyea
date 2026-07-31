-- Checkout fix: the app sends payment_method 'card' | 'etransfer' | 'crypto'
-- (Stripe was dropped in favour of Square), but the original check constraint
-- only allowed 'stripe' | 'etransfer' | 'debit' — so every card and crypto order
-- failed to insert with "violates check constraint orders_payment_method_check".
-- Allow the current values (keep the legacy ones for historical rows).
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method = any (array['card','etransfer','crypto','stripe','debit']));

-- Allow 'cancelled' as a payment status so the loyalty refund/cancel clawback
-- (which reverses points on a refunded OR cancelled order) is DB-valid.
alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status = any (array['pending','paid','failed','refunded','cancelled']));
