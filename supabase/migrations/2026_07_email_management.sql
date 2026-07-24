-- Email management: editable transactional templates + promotional campaigns.
-- Paste into Supabase → SQL Editor → Run. Safe to run more than once.
-- Until this runs, emails still send using their built-in defaults.

-- Admin-editable overrides for the transactional emails. A row here replaces
-- the code default for that key; no row = the default is used.
create table if not exists public.email_templates (
  key         text primary key,   -- welcome | order_confirmation | payment_received | shipped | abandoned_cart
  subject     text not null,
  body        text not null,
  updated_at  timestamptz not null default now()
);
alter table public.email_templates enable row level security;

-- Promotional email blasts sent to the subscriber list (history + audit).
create table if not exists public.campaigns (
  id              uuid primary key default gen_random_uuid(),
  subject         text not null,
  body            text not null,
  discount_code   text,
  audience        text not null default 'subscribers',
  recipient_count integer not null default 0,
  sent_count      integer not null default 0,
  status          text not null default 'sent',
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
alter table public.campaigns enable row level security;
