create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'contact',
  name text,
  email text,
  subject text,
  message text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists inquiries_created_at_idx on public.inquiries (created_at desc);
create index if not exists inquiries_unread_idx on public.inquiries (read) where read = false;

alter table public.inquiries enable row level security;

do $$
declare
  missing text;
begin
  select string_agg(c, ', ')
    into missing
  from unnest(array['type','name','email','subject','message','read','created_at']) as c
  where not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'inquiries' and column_name = c
  );

  if missing is not null then
    raise exception 'inquiries is missing column(s): %', missing;
  end if;
end $$;
