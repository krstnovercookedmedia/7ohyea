-- Fix: signed-in customers couldn't see their own order history.
--
-- The account "Orders" tab and the order-detail page read the orders table with
-- the customer's key (the 'authenticated' role), but orders only had a
-- service-role policy — so RLS returned zero rows and every customer saw an
-- empty order history. This adds a read policy scoped to the signed-in customer:
-- they can see orders matching their account id (new orders) or their verified
-- JWT email (historical / e-transfer orders, which the account page queries by
-- email), and nothing belonging to anyone else. The service role keeps its own
-- full-access policy for all server-side work. Already applied live.

drop policy if exists orders_select_own on public.orders;
create policy orders_select_own on public.orders
  for select to authenticated
  using (
    user_id = auth.uid()
    or lower(email) = lower(auth.jwt() ->> 'email')
  );
