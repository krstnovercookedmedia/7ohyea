-- ============================================================
-- Checkout integrity fixes (found in a backend security review)
--
-- 1. increment_discount_uses() had no guard against exceeding max_uses,
--    so two concurrent checkouts with a 1-use code could both succeed.
--    Now atomic: the row only increments if it's still under its cap.
--
-- 2. orders.stripe_session_id had no uniqueness constraint, so a
--    redelivered Stripe webhook (Stripe does retry) could insert a
--    second order row for the same payment and double-send emails.
--    The webhook handler now also checks for an existing row first —
--    this constraint is the DB-level backstop for that race.
--
-- Safe to run more than once.
-- ============================================================

-- Changing an existing function's return type (void -> boolean) requires a
-- drop first — CREATE OR REPLACE alone rejects that, so this is genuinely
-- idempotent only with the drop included.
drop function if exists public.increment_discount_uses(text);

create function public.increment_discount_uses(code_val text)
returns boolean language sql security definer set search_path = public as $$
  update public.discount_codes
     set uses_count = uses_count + 1
   where upper(code) = upper(code_val)
     and (max_uses is null or uses_count < max_uses)
  returning true;
$$;

create unique index if not exists orders_stripe_session_id_unique
  on public.orders (stripe_session_id)
  where stripe_session_id is not null;
