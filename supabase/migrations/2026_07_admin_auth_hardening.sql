-- ============================================================
-- Admin password-reset tokens were reusable any number of times until
-- their 1-hour expiry (they're stateless signed tokens — nothing tracked
-- whether one had already been redeemed). This table lets the
-- verify-token route mark a token's signature as spent on first use and
-- reject it on any later attempt, without changing the token format.
--
-- Safe to run more than once.
-- ============================================================

create table if not exists public.used_admin_tokens (
  sig      text primary key,
  used_at  timestamptz not null default now()
);
alter table public.used_admin_tokens enable row level security;
-- No public policy — only the server's service role reads/writes this.

-- Old rows are harmless (a token's own expiry already makes it useless
-- after an hour) but there's no reason to keep them around forever.
create index if not exists used_admin_tokens_used_at_idx on public.used_admin_tokens (used_at);
