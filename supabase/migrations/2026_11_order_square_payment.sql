-- Where a card payment taken on our own checkout is recorded.
--
-- square_payment_id  is the handle that looks a payment up in Square's own
--                    dashboard, which is the only place delivered/disputed is
--                    decided. Without it a payment row here and a payment in
--                    Square's ledger cannot be joined, and reconciling a
--                    chargeback means matching on name and amount by eye.
-- square_receipt_url is Square's own receipt page. The store sends its own
--                    branded receipt, but this is the customer-facing proof
--                    that lives at the processor.
--
-- Nullable, and nothing backfills them: every order before this is e-Transfer,
-- crypto, or a card paid through the hosted payment link, none of which have a
-- payment id of ours to record.
--
-- The route writes these in a SEPARATE statement from the one that marks the
-- order paid, on purpose. PostgREST errors the WHOLE update on one unknown
-- column, so folding them together would mean that until this file is applied
-- by hand, a successful card charge fails to mark its own order paid — money
-- taken, order still showing as unpaid. Separate, the worst case is a paid
-- order with no payment id recorded.

alter table public.orders add column if not exists square_payment_id text;
alter table public.orders add column if not exists square_receipt_url text;

-- Looking an order up FROM a Square payment id, which is the direction a
-- dispute arrives in: Square names the payment, we need the order.
create index if not exists orders_square_payment_id_idx
  on public.orders (square_payment_id)
  where square_payment_id is not null;
