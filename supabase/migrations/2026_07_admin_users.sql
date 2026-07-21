-- Multi-user admin with per-section permissions.
create table if not exists public.admin_users (
  id            uuid primary key default gen_random_uuid(),
  email         text unique not null,
  name          text,
  password_hash text not null,
  perms         jsonb not null default '[]',
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
alter table public.admin_users enable row level security;
