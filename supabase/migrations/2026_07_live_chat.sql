-- Native first-party live chat: visitor questions -> admin inbox.
-- All access is via the service role (server API routes), so RLS is enabled
-- with no policies to lock out any direct anon/client access.

create table if not exists public.chat_conversations (
  id               uuid primary key default gen_random_uuid(),
  visitor_token    text not null,                 -- secret held by the visitor's browser
  name             text,
  email            text,                           -- optional, so admins can follow up offline
  status           text not null default 'open',   -- open | closed
  admin_unread     int  not null default 0,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz not null default now(),
  last_visitor_at  timestamptz,
  last_admin_at    timestamptz,
  last_notified_at timestamptz                      -- throttles admin email alerts
);

create table if not exists public.chat_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  sender          text not null,                    -- visitor | admin
  body            text not null,
  created_at      timestamptz not null default now()
);

create index if not exists chat_messages_conv_idx on public.chat_messages (conversation_id, created_at);
create index if not exists chat_conversations_last_idx on public.chat_conversations (last_message_at desc);

alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;
-- (no policies on purpose — service role bypasses RLS; everyone else is denied)
