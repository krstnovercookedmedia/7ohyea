-- Cancelling an order: give back stock, reverse loyalty, and refund the label.
--
-- Two gaps this closes.
--
-- 1. There was no way to record which Shippo transaction produced a label, so a
--    bought label could never be refunded. buyLabel() returned the tracking
--    number and dropped the transaction id, which is the only handle Shippo's
--    /refunds/ endpoint accepts. An unrefunded unused label is real money — the
--    postage is already paid.
--
-- 2. Cancelling could not release stock, because the orders PATCH keyed the
--    release off payment_status = 'cancelled' while the admin panel writes
--    fulfillment_status = 'cancelled'. The column that constraint allows and the
--    column the UI sets were different ones, so the release never fired.

alter table public.orders add column if not exists label_txn    text;
alter table public.orders add column if not exists label_refund text;

comment on column public.orders.label_txn is
  'Shippo (or ClickShip) transaction id for the purchased label. Required to refund it.';
comment on column public.orders.label_refund is
  'Label refund state: queued | success | error | not_applicable. Null = never requested.';

-- fulfillment_status has no check constraint, so 'cancelled' is already legal.
-- payment_status already permits 'cancelled' (2026_07_orders_payment_method_crypto_fix),
-- which is why the dead branch looked plausible. Left as-is: the app now treats
-- fulfillment_status as the cancel signal, and narrowing a constraint on live
-- data buys nothing here.

-- Finding a cancelled order's label to chase a refund by hand.
create index if not exists orders_label_refund_idx
  on public.orders (label_refund)
  where label_refund is not null;
