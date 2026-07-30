-- Security hardening flagged by the Supabase linter (and applied live).
--
-- increment_discount_uses / was_recently_created are SECURITY DEFINER helpers
-- that are only ever called server-side via the service role. An earlier
-- lockdown (2026_07_lock_down_rpcs.sql) revoked EXECUTE from anon/authenticated
-- but not from PUBLIC — and PUBLIC still covers those roles, so the functions
-- stayed callable at /rest/v1/rpc/... by anyone. Revoke PUBLIC properly here.
-- The service role keeps EXECUTE, so checkout is unaffected.
--
-- Also pins handle_updated_at()'s search_path (mutable-search_path warning).
-- Safe to run multiple times.

revoke execute on function public.increment_discount_uses(text) from public, anon, authenticated;
revoke execute on function public.was_recently_created(text)    from public, anon, authenticated;

alter function public.handle_updated_at() set search_path = '';
