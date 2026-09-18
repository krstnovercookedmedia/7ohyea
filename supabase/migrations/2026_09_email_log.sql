create table if not exists public.email_log (
  id           bigserial primary key,
  created_at   timestamptz not null default now(),
  kind         text not null,
  to_email     text not null,
  subject      text not null,
  status       text not null check (status in ('sent', 'failed')),
  provider_id  text,
  error        text,
  order_number text
);

create index if not exists email_log_created_idx  on public.email_log (created_at desc);
create index if not exists email_log_order_idx    on public.email_log (order_number) where order_number is not null;
create index if not exists email_log_to_idx       on public.email_log (lower(to_email));
create index if not exists email_log_status_idx   on public.email_log (status) where status = 'failed';

alter table public.email_log enable row level security;

create or replace function public.prune_email_log()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from public.email_log where created_at < now() - interval '180 days';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke execute on function public.prune_email_log() from public;
revoke execute on function public.prune_email_log() from anon;
revoke execute on function public.prune_email_log() from authenticated;

do $$
begin
  if has_function_privilege('anon', 'public.prune_email_log()', 'execute') then
    raise exception 'prune_email_log is still anon-executable';
  end if;
end;
$$;
