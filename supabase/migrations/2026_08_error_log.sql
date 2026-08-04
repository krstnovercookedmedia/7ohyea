-- Error monitoring.
--
-- The storefront deliberately swallows failures in several places so a
-- third-party outage can't break checkout: transactional email, loyalty awards,
-- the referral clawback, the loyalty config read. Those defaults are right, but
-- they only console.error, and Vercel logs are ephemeral and unaggregated — so
-- nobody ever finds out that points or emails quietly stopped working.
--
-- This gives those paths somewhere durable to report to, with alerting that
-- can't storm: rows are deduplicated by fingerprint and each one may only
-- trigger a notification once per interval, decided inside the function under a
-- row lock so concurrent failures can't each send their own email.
-- Safe to run multiple times.

create table if not exists public.error_log (
  fingerprint text primary key,          -- scope + normalized message
  scope       text not null,             -- e.g. 'loyalty.award', 'client.render'
  message     text not null,
  detail      text,                      -- last occurrence's context (JSON)
  count       int  not null default 1,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  notified_at timestamptz                -- null = never alerted
);

create index if not exists error_log_last_seen_idx on public.error_log (last_seen desc);
create index if not exists error_log_scope_idx     on public.error_log (scope);

-- Service-role only. RLS on with no policy = anon/authenticated read nothing,
-- which matters because error detail can contain internal context.
alter table public.error_log enable row level security;

-- Record an occurrence and decide, atomically, whether the caller should alert.
-- Returns should_notify=true at most once per p_notify_after per fingerprint;
-- the notified_at stamp is taken inside the same locked transaction, so twenty
-- simultaneous failures produce one email, not twenty.
create or replace function public.record_error(
  p_fingerprint  text,
  p_scope        text,
  p_message      text,
  p_detail       text,
  p_notify_after interval
) returns table (should_notify boolean, occurrences int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  r     public.error_log%rowtype;
begin
  insert into public.error_log (fingerprint, scope, message, detail, count, first_seen, last_seen)
  values (p_fingerprint, p_scope, left(p_message, 2000), left(p_detail, 4000), 0, v_now, v_now)
  on conflict (fingerprint) do nothing;

  select * into r from public.error_log where fingerprint = p_fingerprint for update;

  update public.error_log
     set count     = count + 1,
         last_seen = v_now,
         detail    = coalesce(left(p_detail, 4000), detail),
         message   = left(p_message, 2000)
   where fingerprint = p_fingerprint
  returning * into r;

  if r.notified_at is null or v_now - r.notified_at > p_notify_after then
    update public.error_log set notified_at = v_now where fingerprint = p_fingerprint;
    return query select true, r.count;
  end if;

  return query select false, r.count;
end $$;

-- Keep the table bounded: drop anything not seen in 90 days.
create or replace function public.prune_error_log()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.error_log where last_seen < now() - interval '90 days';
$$;

-- security definer, so must not be callable by anon/authenticated.
-- Revoking from PUBLIC does NOT cover both, contrary to what this comment used
-- to claim: Supabase's default privileges grant anon and authenticated
-- explicitly at creation, and those grants outlive a PUBLIC revoke. Name all
-- three. See 2026_08_lock_down_rpcs_v2.sql for the incident this caused.
revoke execute on function public.record_error(text, text, text, text, interval) from public, anon, authenticated;
revoke execute on function public.prune_error_log() from public, anon, authenticated;
grant execute on function public.record_error(text, text, text, text, interval) to service_role;
grant execute on function public.prune_error_log() to service_role;
