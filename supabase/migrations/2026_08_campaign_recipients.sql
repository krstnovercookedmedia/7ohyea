-- Per-recipient record for every campaign send.
-- Paste into Supabase → SQL Editor → Run. Safe to run more than once.
--
-- WHY THIS EXISTS
--
-- The campaign route used to send the whole list inside one HTTP request, in a
-- sequential `for` loop, and record nothing but two counters *after* the loop
-- finished. Three separate failures came out of that, and all three are worst on
-- exactly the send that matters most — the one-time email telling existing
-- customers to create a new password:
--
--   1. The request is killed long before a real list finishes. A serverless
--      function gets 10s by default; a few hundred emails need minutes. So a
--      fraction go out, the insert at the end never runs, and there is NO RECORD
--      AT ALL of what happened.
--
--   2. Because nothing was recorded, retrying was unsafe. The only way to reach
--      the customers who were missed was to send to everyone again, which
--      double-emails everyone who already got it.
--
--   3. `sent_count` was a lie. sendEmail() RETURNS false on failure rather than
--      throwing, so the `catch` never fired and the counter incremented on
--      rejected addresses too. A campaign Resend refused outright was recorded
--      as fully delivered.
--
-- One row per recipient fixes all three: the work is resumable because 'pending'
-- is a queryable state, a resumed run can't re-send to a row already marked
-- 'sent', and a failure is a durable row with the reason on it rather than a
-- number that quietly didn't increment.
create table if not exists public.campaign_recipients (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  email       text not null,
  -- pending: not yet sent. sent: accepted by the provider. failed: gave up after
  -- MAX_ATTEMPTS tries.
  status      text not null default 'pending',
  -- Retry counter, because a failure is usually the provider's rate limit rather
  -- than a bad address. Marking a rate-limited recipient 'failed' on the first
  -- refusal would drop a real customer permanently and silently, which is the
  -- failure mode this whole table exists to remove.
  attempts    integer not null default 0,
  error       text,
  sent_at     timestamptz,
  created_at  timestamptz not null default now(),
  constraint campaign_recipients_status_check check (status in ('pending', 'sent', 'failed'))
);

-- The guarantee that makes a retry safe: one row per address per campaign, so a
-- resumed run cannot create a second send for someone already recorded.
create unique index if not exists campaign_recipients_unique_idx
  on public.campaign_recipients (campaign_id, lower(email));

-- The drain query: "give me the next pending rows for this campaign".
create index if not exists campaign_recipients_pending_idx
  on public.campaign_recipients (campaign_id, status);

alter table public.campaign_recipients enable row level security;
-- No policy, deliberately: RLS on with no policy denies anon and authenticated
-- outright, and the service role bypasses RLS. This table is written only by
-- /api/admin/campaigns. (The advisor's rls_enabled_no_policy notice is the
-- desired state here, not a finding — see CLAUDE.md.)

-- Campaign-level totals. `failed_count` is new: previously a campaign could only
-- report how many were "sent", so a run where every address was rejected looked
-- identical to a clean one.
alter table public.campaigns add column if not exists failed_count integer not null default 0;

-- 'sending' is new and is what makes the resume visible in the admin: a campaign
-- interrupted halfway stays 'sending' with pending recipients, instead of
-- looking finished. 'partial' means it ran to completion but some addresses
-- failed permanently.
alter table public.campaigns drop constraint if exists campaigns_status_check;
alter table public.campaigns add constraint campaigns_status_check
  check (status in ('draft', 'sending', 'sent', 'partial', 'failed'));
