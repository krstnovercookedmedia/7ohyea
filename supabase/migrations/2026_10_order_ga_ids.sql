-- GA4's client and session ids, captured from the visitor's own `_ga` cookies
-- when the order is placed, so the `purchase` sent server-side when the order is
-- marked PAID is attributed to the visit (and channel) that produced it.
--
-- OPTIONAL. Until this is applied the order route's write fails silently and
-- the purchase is still sent, under a stand-in client id: revenue counts, only
-- the channel is lost (it reads as Direct / "(not set)").
--
-- Nullable, no default, no index: nothing queries these; they are read back
-- only on the row being marked paid. Not personal data — a random id gtag
-- generated in the browser.
--
-- RLS: `orders_select_own` returns the whole row to the signed-in customer,
-- which is fine here — it is their own browser's id.

alter table public.orders add column if not exists ga_client_id text;
alter table public.orders add column if not exists ga_session_id text;
