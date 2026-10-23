-- 7OHYEA — the popup's first-order code: ONE code per email address.
--
-- /api/welcome-offer writes a row here and a matching discount_codes row
-- (single use), then EMAILS the code — it is never shown on screen, which is
-- what makes "one per email" mean one per inbox rather than one per typed
-- string. Checkout (priceOrder) looks the code up here to check it is being
-- used by the address it was sent to, on that address's first order.
-- Safe to run more than once.
--
-- Why a table rather than a code derived from the email by a keyed hash: the
-- key would have to come from an environment variable, and rotating it would
-- silently turn every issued-but-unused code into "this code belongs to a
-- different address" at checkout. A stored pairing cannot drift.

create table if not exists public.welcome_offers (
  -- normalised (lowercase, plus-tag dropped, gmail dots removed — coupons.ts
  -- normalizeEmail), so variants of one inbox are one row and one code.
  norm_email  text primary key,
  email       text not null,
  code        text not null unique,
  created_at  timestamptz not null default now()
);

alter table public.welcome_offers enable row level security;

do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'welcome_offers') then
    raise exception 'welcome_offers must have NO RLS policy — it is server-only';
  end if;
end $$;
