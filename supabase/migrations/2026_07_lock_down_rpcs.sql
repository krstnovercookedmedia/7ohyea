-- ============================================================
-- Supabase's security advisor flagged that increment_discount_uses and
-- was_recently_created are SECURITY DEFINER functions callable by ANYONE
-- directly through the public REST API (/rest/v1/rpc/<fn>), with no auth
-- and completely bypassing the application's own validation. Someone could
-- call increment_discount_uses directly to burn through a limited-use
-- promo code's redemption count without ever placing an order.
--
-- A first attempt at this (revoking EXECUTE from anon/authenticated) did
-- NOT work — Postgres grants EXECUTE on newly created functions to the
-- PUBLIC pseudo-role by default, and every real role implicitly inherits
-- whatever PUBLIC has. Revoking from anon/authenticated directly doesn't
-- remove what they still get through PUBLIC. This revokes from PUBLIC too,
-- which is the piece that actually locks it down.
--
-- Safe to run more than once.
-- ============================================================

revoke execute on function public.increment_discount_uses(text) from public;
revoke execute on function public.was_recently_created(text) from public;
revoke execute on function public.increment_discount_uses(text) from anon, authenticated;
revoke execute on function public.was_recently_created(text) from anon, authenticated;

-- service_role (what the server actually uses) keeps access — revoking from
-- PUBLIC/anon/authenticated doesn't touch it.
grant execute on function public.increment_discount_uses(text) to service_role;
grant execute on function public.was_recently_created(text) to service_role;
