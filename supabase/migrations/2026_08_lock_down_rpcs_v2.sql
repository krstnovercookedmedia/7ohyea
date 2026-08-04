-- ============================================================
-- Close the SECURITY DEFINER RPC hole a second time — properly, and for every
-- function rather than a hand-listed few.
--
-- 2026_07_lock_down_rpcs.sql fixed increment_discount_uses and
-- was_recently_created. Every SECURITY DEFINER function added AFTER it
-- (check_rate_limit, clear_rate_limit, record_error, reserve_stock,
-- release_stock, prune_error_log, prune_rate_limits) wrote only
--
--     revoke execute on function f from public;
--
-- and was left callable by anon. Verified against the live ACLs, which read
-- `postgres=X/postgres | anon=X/postgres | authenticated=X/postgres | ...`.
--
-- WHY `revoke ... from public` IS NOT ENOUGH ON SUPABASE
-- Supabase ships `alter default privileges in schema public grant all on
-- functions to anon, authenticated, service_role`. So a new function gets
-- EXPLICIT per-role grants at creation time, on top of the PUBLIC default.
-- Revoking PUBLIC removes the `=X/` entry and leaves `anon=X/` untouched.
-- Both halves are required: revoke from PUBLIC *and* from the named roles.
-- (The reverse is also true, which is what the 2026_07 migration's comment
-- describes — revoking only the named roles leaves the PUBLIC grant.)
--
-- WHAT WAS REACHABLE with nothing but the anon key that ships in the browser
-- bundle, via POST /rest/v1/rpc/<fn>, bypassing every application check:
--   • clear_rate_limit  — reset your own counter, which turns admin-login
--                         brute-force protection into a no-op. Worst of these.
--   • release_stock     — invent inventory, so the shop sells what it doesn't have.
--   • reserve_stock     — drain any product to zero. Denial of inventory.
--   • record_error      — forge error_log rows, and since the caller controls the
--                         fingerprint, bypass the one-alert-per-hour dedup to
--                         flood ADMIN_EMAIL.
--   • prune_error_log   — delete the error trail, i.e. the audit record.
--   • prune_rate_limits — wipe all rate-limit state at once.
--   • check_rate_limit  — burn someone else's budget under a guessed key.
--
-- Done as a loop, not a list, because the list approach has now failed twice:
-- a new SECURITY DEFINER function is exposed by default, and remembering the
-- incantation per-migration is exactly the step that keeps getting missed. This
-- revokes from every SECURITY DEFINER function in `public`. That is correct here
-- because all of them are server-only, called with the service-role key.
--
-- If a future function genuinely must be callable by anon, add it to the
-- allowlist below rather than skipping the loop — and re-grant it explicitly, so
-- the exposure is a deliberate line in a migration instead of a default.
--
-- service_role is never revoked, so the application is unaffected.
-- Safe to run more than once.
-- ============================================================

do $$
declare
  fn record;
  -- Functions intentionally reachable by anon/authenticated. Empty today.
  allowlist text[] := array[]::text[];
begin
  for fn in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.prosecdef                      -- SECURITY DEFINER only
      and not (p.proname = any (allowlist))
  loop
    execute format('revoke execute on function %s from public', fn.sig);
    execute format('revoke execute on function %s from anon, authenticated', fn.sig);
    execute format('grant  execute on function %s to service_role', fn.sig);
    raise notice 'locked down %', fn.sig;
  end loop;
end $$;

-- Stop the recurrence at the source: make the default for FUTURE functions
-- service-role-only, so a new SECURITY DEFINER function is not born public.
-- Applies to functions created by `postgres` (what the SQL editor and the MCP
-- both use) in this schema.
alter default privileges for role postgres in schema public
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

-- Assert the outcome, so a silent partial application can't pass as success.
do $$
declare leaked text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
    into leaked
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prokind = 'f'
    and p.prosecdef
    and has_function_privilege('anon', p.oid, 'execute');

  if leaked is not null then
    raise exception 'SECURITY DEFINER functions still executable by anon: %', leaked;
  end if;
end $$;
