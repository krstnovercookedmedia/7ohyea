-- Durable admin login rate limiting.
-- The limiter used to be a Map in process memory. On Vercel each invocation can
-- land on a different (often cold-started) instance, so the 5-attempts / 15-min
-- lockout was per-instance rather than global — an attacker spreading requests
-- across enough instances effectively reset the counter each time.
--
-- Moving the buckets into Postgres makes the window shared by every instance.
-- The check-and-increment happens inside one plpgsql function under a row lock
-- so two simultaneous attempts can't both read "4 attempts" and both pass.
-- Safe to run multiple times.

create table if not exists public.rate_limits (
  key          text primary key,
  count        int not null default 0,
  first_at     timestamptz not null default now(),
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);

-- Lets the cleanup below use an index instead of scanning.
create index if not exists rate_limits_updated_at_idx on public.rate_limits (updated_at);

-- Service-role only: every caller is a server route using the service key.
-- RLS on with no policy = anon/authenticated can read nothing.
alter table public.rate_limits enable row level security;

-- Returns whether this key is currently blocked, incrementing its counter as a
-- side effect. Mirrors the previous in-memory semantics exactly:
--   • locked and still inside the lockout  → blocked
--   • no bucket / window elapsed / lockout just expired → fresh window, allowed
--   • otherwise increment; over the cap → start a lockout and block
create or replace function public.check_rate_limit(
  p_key        text,
  p_max        int,
  p_window_ms  bigint,
  p_lockout_ms bigint
) returns table (blocked boolean, retry_after_sec int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now    timestamptz := now();
  v_window interval    := make_interval(secs => p_window_ms  / 1000.0);
  v_lock   interval    := make_interval(secs => p_lockout_ms / 1000.0);
  r        public.rate_limits%rowtype;
begin
  -- Ensure the row exists, then take a row lock so concurrent attempts on the
  -- same key serialize instead of interleaving read-modify-write.
  insert into public.rate_limits (key, count, first_at, updated_at)
  values (p_key, 0, v_now, v_now)
  on conflict (key) do nothing;

  select * into r from public.rate_limits where key = p_key for update;

  if r.locked_until is not null and v_now < r.locked_until then
    return query select true, ceil(extract(epoch from (r.locked_until - v_now)))::int;
    return;
  end if;

  if r.locked_until is not null or v_now - r.first_at > v_window then
    update public.rate_limits
       set count = 1, first_at = v_now, locked_until = null, updated_at = v_now
     where key = p_key;
    return query select false, 0;
    return;
  end if;

  update public.rate_limits
     set count = count + 1, updated_at = v_now
   where key = p_key
  returning * into r;

  if r.count > p_max then
    update public.rate_limits
       set locked_until = v_now + v_lock, updated_at = v_now
     where key = p_key;
    return query select true, ceil(extract(epoch from v_lock))::int;
    return;
  end if;

  return query select false, 0;
end $$;

-- Called after a successful login so a legitimate user isn't left mid-window.
create or replace function public.clear_rate_limit(p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.rate_limits where key = p_key;
$$;

-- Drop buckets nobody has touched in a day, so the table can't grow without
-- bound off spoofed-IP keys.
create or replace function public.prune_rate_limits()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.rate_limits
   where updated_at < now() - interval '1 day'
     and (locked_until is null or locked_until < now());
$$;

-- These are security definer, so they must not be callable by anon/authenticated
-- clients. Revoking from PUBLIC does NOT cover both, contrary to what this
-- comment used to claim: Supabase's default privileges grant anon and
-- authenticated explicitly at creation and those grants survive a PUBLIC revoke.
-- Leaving clear_rate_limit exposed let anyone reset their own counter, which made
-- admin-login brute-force protection a no-op. See 2026_08_lock_down_rpcs_v2.sql.
revoke execute on function public.check_rate_limit(text, int, bigint, bigint) from public, anon, authenticated;
revoke execute on function public.clear_rate_limit(text) from public, anon, authenticated;
revoke execute on function public.prune_rate_limits() from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, int, bigint, bigint) to service_role;
grant execute on function public.clear_rate_limit(text) to service_role;
grant execute on function public.prune_rate_limits() to service_role;
