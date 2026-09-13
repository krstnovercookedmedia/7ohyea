alter table public.subscribers
  add column if not exists source text not null default 'signup';

comment on column public.subscribers.source is
  'How the address reached the list: signup (the newsletter form) or import (added in /admin). An imported address is not a new signup, so the New this week / New this month counters and the subscriber digest exclude it.';

create index if not exists subscribers_source_idx on public.subscribers (source);

do $$
declare imported int; signups int;
begin
  select count(*) into imported from public.subscribers where source = 'import';
  select count(*) into signups from public.subscribers where source <> 'import';
  raise notice 'subscribers: % from the signup form, % imported', signups, imported;
end $$;
