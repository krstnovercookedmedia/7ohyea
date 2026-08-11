-- ============================================================
-- 7OHYEA — full schema bundle for a FRESH Supabase project
-- ============================================================
-- GENERATED FILE. Do not hand-edit. Regenerate with
-- scripts/build-sql-bundle.sh, which is what produced this.
--
-- Contents: supabase/schema.sql followed by all 32 files in
-- supabase/migrations/ in filename order — the same order and the same
-- content as applying them one at a time, just in a single paste so the
-- SQL editor gets used once instead of thirty-three times.
--
-- Safe to concatenate: no file uses psql meta-commands (\i, \c) and none
-- opens its own transaction, so nothing conflicts with the editor's own
-- statement handling. Dollar-quoted function bodies are passed through
-- untouched.
--
-- ⚠️ For a NEW, EMPTY project only. Statements are written to be
-- idempotent (`create table if not exists`, `drop policy if exists`), but
-- running this against a database that already holds data has not been
-- checked.
--
-- ⚠️ AFTER RUNNING THIS, run the RPC lockdown check. The lockdown
-- migration asserts its own success, but it sits 28th of 32 and cannot
-- see the two functions the 32nd (stock_reservation) creates:
--
--   select p.proname
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.prosecdef
--     and has_function_privilege('anon', p.oid, 'execute');
--
-- That must return ZERO ROWS. Anything listed is callable by anyone
-- holding the anon key, which ships in the browser bundle.
-- ============================================================


-- ###########################################################
-- ## BASE SCHEMA — supabase/schema.sql
-- ###########################################################

-- ============================================================
-- 7OHYEA — Supabase Schema
-- Safe to re-run: uses IF NOT EXISTS and drops policies before recreating
-- ============================================================

-- Orders table
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  address JSONB DEFAULT '{}',
  items JSONB NOT NULL DEFAULT '[]',
  subtotal NUMERIC(10,2) NOT NULL,
  shipping NUMERIC(10,2) DEFAULT 0,
  total NUMERIC(10,2) NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('card', 'etransfer', 'crypto')),
  payment_status TEXT DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  fulfillment_status TEXT DEFAULT 'unfulfilled' CHECK (fulfillment_status IN ('unfulfilled', 'fulfilled', 'cancelled')),
  -- Vestigial Stripe columns. Stripe is gone, but 2026_07_checkout_integrity.sql
  -- builds a unique index on stripe_session_id, so a fresh install still needs
  -- these to exist for the migration chain to apply cleanly.
  stripe_session_id TEXT,
  stripe_payment_intent TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_full_access" ON public.orders;
CREATE POLICY "service_full_access" ON public.orders
  TO service_role USING (true) WITH CHECK (true);

-- Contact inquiries
CREATE TABLE IF NOT EXISTS public.inquiries (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  type TEXT DEFAULT 'contact' CHECK (type IN ('contact', 'wholesale', 'partner')),
  name TEXT,
  email TEXT NOT NULL,
  subject TEXT,
  message TEXT NOT NULL,
  read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_full_access" ON public.inquiries;
CREATE POLICY "service_full_access" ON public.inquiries
  TO service_role USING (true) WITH CHECK (true);

-- Function to update updated_at automatically
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS on_orders_updated ON public.orders;
CREATE TRIGGER on_orders_updated
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ================================================================
-- CMS TABLES
-- ================================================================

CREATE TABLE IF NOT EXISTS public.products (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  sub         text,
  cat         text NOT NULL DEFAULT 'tab7oh',
  strength    text NOT NULL DEFAULT 's30',
  tone        text DEFAULT 't1',
  price       numeric(10,2) NOT NULL,
  compare_at  numeric(10,2),
  count       text,
  mg          text,
  purity      text DEFAULT 'Lab-tested',
  form        text DEFAULT 'Pressed tablet',
  rating      numeric(3,1) DEFAULT 4.9,
  reviews     int DEFAULT 0,
  badge       text,
  blurb       text,
  use_note    text DEFAULT 'Analytical & research use only',
  serving     text DEFAULT 'Not for human consumption',
  img         text,
  active      boolean DEFAULT true,
  sort_order  int DEFAULT 0,
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.blog_posts (
  id          text PRIMARY KEY,
  title       text NOT NULL,
  cat         text,
  read_time   text,
  date_label  text,
  tone        text DEFAULT 't1',
  excerpt     text,
  body        text,
  img         text,
  featured    boolean DEFAULT false,
  published   boolean DEFAULT false,
  sort_order  int DEFAULT 0,
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.site_content (
  key         text PRIMARY KEY,
  value       text,
  updated_at  timestamptz DEFAULT now()
);

ALTER TABLE public.products     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_full_access"        ON public.products;
DROP POLICY IF EXISTS "public read active products" ON public.products;
CREATE POLICY "service_full_access"        ON public.products TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "public read active products" ON public.products FOR SELECT USING (active = true);

DROP POLICY IF EXISTS "service_full_access"         ON public.blog_posts;
DROP POLICY IF EXISTS "public read published posts"  ON public.blog_posts;
CREATE POLICY "service_full_access"         ON public.blog_posts TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "public read published posts"  ON public.blog_posts FOR SELECT USING (published = true);

DROP POLICY IF EXISTS "service_full_access"      ON public.site_content;
DROP POLICY IF EXISTS "public read site content" ON public.site_content;
CREATE POLICY "service_full_access"      ON public.site_content TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "public read site content" ON public.site_content FOR SELECT USING (true);

-- ================================================================
-- SEED DATA – Products (all 13)
-- ================================================================
INSERT INTO public.products (id, name, sub, cat, strength, tone, price, compare_at, count, mg, purity, form, rating, reviews, badge, blurb, use_note, serving, img, active, sort_order) VALUES
  ('berry-cherry-15','15 mg 7OH Tablet — Berry Cherry','Lowest strength · flavored','tab7oh','s15','t6',3,3.5,'Single tablet · 15 mg 7OH','15 mg','Lab-tested','Pressed tablet',4.9,0,'On sale','A calibrated 15 mg 7-hydroxymitragynine reference tablet in a Berry Cherry profile. Research-grade and lab-tested for consistent, reproducible alkaloid content batch to batch.','Analytical & research use only','Not for human consumption','/products/berry-cherry-15.webp',true,1),
  ('grape-15','15 mg 7OH Tablet — Grape','Lowest strength · flavored','tab7oh','s15','t3',3,3.5,'Single tablet · 15 mg 7OH','15 mg','Lab-tested','Pressed tablet',4.8,0,'On sale','A calibrated 15 mg 7OH reference tablet in a Grape profile. Lab-tested for purity and consistent strength, made for controlled study workflows.','Analytical & research use only','Not for human consumption','/products/grape-15.webp',true,2),
  ('blue-razz-30','30 mg 7OH Tablet — Blue Raspberry','Mid strength · flavored','tab7oh','s30','t2',6,7,'Single tablet · 30 mg 7OH','30 mg','Lab-tested','Pressed tablet',4.9,0,'10% off','Our 30 mg 7OH reference tablet in a Blue Raspberry profile. Calibrated strength and verified purity for reproducible analytical work.','Analytical & research use only','Not for human consumption','/products/blue-razz-30.webp',true,3),
  ('strawberry-lime-30','30 mg 7OH Tablet — Strawberry Lime','Mid strength · flavored','tab7oh','s30','t1',6,7,'Single tablet · 30 mg 7OH','30 mg','Lab-tested','Pressed tablet',4.8,0,'On sale','A 30 mg 7OH reference tablet in a Strawberry Lime profile. Lab-tested, consistent, and made for controlled research environments.','Analytical & research use only','Not for human consumption','/products/strawberry-lime-30.webp',true,4),
  ('lime-30','30 mg 7OH Tablet — Lime','Mid strength · flavored','tab7oh','s30','t4',6,7,'Single tablet · 30 mg 7OH','30 mg','Lab-tested','Pressed tablet',4.7,0,'On sale','A 30 mg 7OH reference tablet in a Lime profile. Standardized strength and verified alkaloid content for reproducible study results.','Analytical & research use only','Not for human consumption','/products/lime-30.webp',true,5),
  ('orange-50','50 mg 7OH Tablet — Orange','Highest strength · flavored','tab7oh','s50','t5',9,10,'Single tablet · 50 mg 7OH','50 mg','Lab-tested','Pressed tablet',4.8,0,'Highest strength','Our highest-strength 50 mg 7OH reference tablet in an Orange profile. Calibrated for protocols that require a larger, consistent reference dose.','Analytical & research use only','Not for human consumption','/products/orange-50.webp',true,6),
  ('fruit-punch-50','50 mg 7OH Tablet — Fruit Punch','Highest strength · flavored','tab7oh','s50','t6',9,10,'Single tablet · 50 mg 7OH','50 mg','Lab-tested','Pressed tablet',4.8,0,'Highest strength','A 50 mg 7OH reference tablet in a Fruit Punch profile. Verified purity and reproducible strength for demanding analytical workflows.','Analytical & research use only','Not for human consumption','/products/fruit-punch-50.webp',true,7),
  ('lemon-mit-100','100 mg Mitragynine Tablet — Lemon','Mitragynine reference · flavored','mit','pure','t4',2.4,3.5,'Single tablet · 100 mg mitragynine','100 mg','Lab-tested','Pressed tablet',4.7,0,'On sale','A 100 mg mitragynine extract reference tablet in a Lemon profile. Lab-tested for consistent mitragynine content in comparative studies.','Analytical & research use only','Not for human consumption','/products/lemon-mit-100.webp',true,8),
  ('mit-fullspectrum-43','43% Mitragynine "Full Spectrum" Powder','Full-spectrum reference material','mit','pure','t3',6.75,null,'Sold per gram','43% MIT','Lab-tested','Loose powder',4.8,0,'New','A 43% mitragynine full-spectrum powder for method development and comparative analysis. Domestic, lab-verified reference material.','Analytical & research use only','Not for human consumption','/products/mit-fullspectrum-43.webp',true,9),
  ('mit-95','95% Mitragynine Powder','High-purity reference material','mit','pure','t2',13.5,null,'Sold per gram','95% MIT','Lab-tested','Loose powder',4.9,0,null,'A 95% pure mitragynine powder for analytical reference and method validation. Rigorously tested for purity and consistency.','Analytical & research use only','Not for human consumption','/products/mit-95.webp',true,10),
  ('powder-7oh-77','77% Pure 7OH Powder','7OH reference material','powder','pure','t1',50,null,'Sold per gram','77% 7OH','Lab-tested','Loose powder',4.8,0,null,'A 77% pure 7-hydroxymitragynine powder for laboratory reference and analytical study. Verified purity, shipped domestically from BC.','Analytical & research use only','Not for human consumption','/products/powder-7oh-77.webp',true,11),
  ('powder-7oh-83','83% Pure 7OH Powder','7OH reference material','powder','pure','t5',55,null,'Sold per gram','83% 7OH','Lab-tested','Loose powder',4.8,0,null,'An 83% pure 7OH powder for reproducible analytical reference work. Independently tested for purity and alkaloid content.','Analytical & research use only','Not for human consumption','/products/powder-7oh-83.webp',true,12),
  ('powder-7oh-93','93% Pure 7OH Powder','Highest-purity 7OH reference','powder','pure','t6',65,null,'Sold per gram','93% 7OH','Lab-tested','Loose powder',4.9,0,'Highest purity','Our highest-purity 93% 7OH powder, for analytical reference requiring the most consistent and reproducible material. Lab-verified, made in Canada.','Analytical & research use only','Not for human consumption','/products/powder-7oh-93.webp',true,13)
ON CONFLICT (id) DO NOTHING;

-- ================================================================
-- SEED DATA – Blog Posts (6 articles)
-- ================================================================
INSERT INTO public.blog_posts (id, title, cat, read_time, date_label, tone, excerpt, body, featured, published, sort_order) VALUES
  (
    'what-is-7oh',
    'What is 7-hydroxymitragynine, really?',
    'Science', '6 min', 'May 2026', 't1',
    'The alkaloid behind the name 7OHYEA — what it is, how it differs from raw leaf, and why potency demands more care, not less.',
    $body$<p>You've probably seen "7OH" on labels and in forum threads, usually wrapped in either hype or fear. The truth is more ordinary, and more useful: <strong>7-hydroxymitragynine is one of the alkaloids that occurs naturally in the kratom leaf</strong> — present in small amounts, and considerably more active than the leaf's primary compound, mitragynine.</p><h2>It's a minor alkaloid by quantity, a major one by effect</h2><p>Raw kratom leaf is mostly mitragynine, with 7-hydroxymitragynine making up a fraction of a percent. But potency and quantity aren't the same thing. A little 7OH goes a long way, which is exactly why concentrated tablets deserve more respect — not less — than a scoop of powder.</p><blockquote>The more potent the format, the smaller your starting step should be. Potency is a reason to slow down, never to speed up.</blockquote><h2>Why we standardize and test every batch</h2><p>Because 7OH is so active, small variations matter. That's the entire reason we produce in a controlled facility and put each batch through an independent lab: so the number on the label is the number in the tablet. When you can see the alkaloid content, you can make a real decision instead of a hopeful guess.</p><ul><li><strong>Known content</strong> — every batch is quantified before it ships.</li><li><strong>No spiking</strong> — we don't lace products with mystery additives.</li><li><strong>Matched paperwork</strong> — the COA you read is the batch you receive.</li></ul><h2>What this means for how you use it</h2><p>If you're coming from raw leaf, do not assume your usual amount translates. Start at the lowest available step, wait a full 45 minutes, and judge from there. Keep rest days. Don't combine it with alcohol or other sedatives.</p><div class="callout"><strong>Not medical advice.</strong> This article is general information, not a recommendation. 7OH products are sold for laboratory and research use and aren't approved to treat any condition.</div>$body$,
    true, true, 1
  ),
  ('start-low','Start low, go slow: a beginner''s first week','Responsible use','5 min','May 2026','t4','A practical, no-hype walkthrough of finding your floor before your ceiling.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,2),
  ('read-coa','How to actually read a certificate of analysis','Transparency','4 min','Apr 2026','t3','Alkaloid percentages, heavy-metal limits, microbial screens — decoded line by line.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,3),
  ('kratom-sleep','7OH, rest, and recovery: what people report','Wellness','5 min','Apr 2026','t5','Why some reach for a low evening dose — and the honest limits of what we can claim.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,4),
  ('tolerance','Tolerance and rest days, explained','Responsible use','4 min','Mar 2026','t6','How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,5),
  ('storage','Storing botanicals so they actually last','Practical','3 min','Mar 2026','t2','Light, heat, and humidity are the enemies of alkaloid content. Here''s the simple fix.','<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>',false,true,6)
ON CONFLICT (id) DO NOTHING;

-- ================================================================
-- SEED DATA – Site Content
-- ================================================================
INSERT INTO public.site_content (key, value) VALUES
  ('home_eyebrow',   'Lab-tested · ships from Nanaimo, BC'),
  ('home_headline',  'Research-grade 7OH — calibrated for serious study.'),
  ('home_subtext',   'Consistent alkaloid content, independent lab reports, and domestic shipping. 7-hydroxymitragynine reference material made for researchers who care about reproducibility.'),
  ('about_headline', 'We exist because lab-grade consistency matters.'),
  ('about_body_1',   'Imprecise reference material produces imprecise results. We started 7OHYEA to solve the consistency problem — not to sell hype, not to chase volume, but to make it possible to work with 7-hydroxymitragynine without wondering if batch two will behave like batch one.'),
  ('about_body_2',   'Every product leaves our Nanaimo facility with an independent certificate of analysis attached. The alkaloid content on the label is the alkaloid content in the tablet. That sounds like the floor, not the ceiling — and it is. It''s just a floor most of the category never clears.'),
  ('about_body_3',   'We ship domestically, test independently, and keep the catalog small enough to keep it honest. Research use only, always.')
ON CONFLICT (key) DO NOTHING;


-- ###########################################################
-- ## MIGRATION 01/32 — 2026_07_abandoned_carts.sql
-- ###########################################################

-- Abandoned-checkout recovery.
-- Saves a customer's in-progress checkout (email + items) so a daily cron can
-- email them a $5 code if they don't complete the order. Paste into
-- Supabase → SQL Editor → Run. Safe to run more than once.

create table if not exists public.abandoned_carts (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  norm_email    text not null unique,      -- one row per customer (dedup key)
  items         jsonb not null default '[]'::jsonb,
  subtotal      numeric not null default 0,
  reminded_at   timestamptz,               -- set when the recovery email is sent
  converted_at  timestamptz,               -- set when they place an order
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Cron filters on these; index keeps it fast as the table grows.
create index if not exists abandoned_carts_pending_idx
  on public.abandoned_carts (updated_at)
  where reminded_at is null and converted_at is null;

-- Service-role-only access (matches the app's other private tables).
alter table public.abandoned_carts enable row level security;

-- The $5 recovery code the email hands out. Guests can use it (login_required
-- = false); $25 minimum order so it can't be applied to a single small item.
insert into public.discount_codes (code, type, value, min_order, active, login_required, max_uses)
select 'COMEBACK5', 'fixed', 5, 25, true, false, null
where not exists (select 1 from public.discount_codes where code = 'COMEBACK5');


-- ###########################################################
-- ## MIGRATION 02/32 — 2026_07_admin_auth_hardening.sql
-- ###########################################################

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


-- ###########################################################
-- ## MIGRATION 03/32 — 2026_07_admin_users.sql
-- ###########################################################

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


-- ###########################################################
-- ## MIGRATION 04/32 — 2026_07_chat_assign.sql
-- ###########################################################

-- Assign chat conversations to a team member.
alter table public.chat_conversations add column if not exists assigned_to text;


-- ###########################################################
-- ## MIGRATION 05/32 — 2026_07_chat_enhancements.sql
-- ###########################################################

-- Live chat enhancements: pre-chat capture + agent context.
alter table public.chat_conversations add column if not exists topic   text;  -- what they need help with
alter table public.chat_conversations add column if not exists page    text;  -- page they started chat on
alter table public.chat_conversations add column if not exists context text;  -- cart summary at chat start


-- ###########################################################
-- ## MIGRATION 06/32 — 2026_07_checkout_integrity.sql
-- ###########################################################

-- ============================================================
-- Checkout integrity fixes (found in a backend security review)
--
-- 1. increment_discount_uses() had no guard against exceeding max_uses,
--    so two concurrent checkouts with a 1-use code could both succeed.
--    Now atomic: the row only increments if it's still under its cap.
--
-- 2. orders.stripe_session_id had no uniqueness constraint, so a
--    redelivered Stripe webhook (Stripe does retry) could insert a
--    second order row for the same payment and double-send emails.
--    The webhook handler now also checks for an existing row first —
--    this constraint is the DB-level backstop for that race.
--
-- Safe to run more than once.
-- ============================================================

-- Changing an existing function's return type (void -> boolean) requires a
-- drop first — CREATE OR REPLACE alone rejects that, so this is genuinely
-- idempotent only with the drop included.
drop function if exists public.increment_discount_uses(text);

create function public.increment_discount_uses(code_val text)
returns boolean language sql security definer set search_path = public as $$
  update public.discount_codes
     set uses_count = uses_count + 1
   where upper(code) = upper(code_val)
     and (max_uses is null or uses_count < max_uses)
  returning true;
$$;

create unique index if not exists orders_stripe_session_id_unique
  on public.orders (stripe_session_id)
  where stripe_session_id is not null;


-- ###########################################################
-- ## MIGRATION 07/32 — 2026_07_coupon_security.sql
-- ###########################################################

-- Secure, one-time-per-account coupons.
alter table public.discount_codes add column if not exists per_account_limit int default 1;
alter table public.discount_codes add column if not exists login_required boolean not null default true;

create table if not exists public.coupon_redemptions (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,
  user_id     uuid,
  email       text,
  norm_email  text,       -- normalized to defeat dot/plus-tag email tricks
  order_number text,
  created_at  timestamptz not null default now()
);
create index if not exists coupon_redemptions_code_user_idx  on public.coupon_redemptions (code, user_id);
create index if not exists coupon_redemptions_code_email_idx on public.coupon_redemptions (code, norm_email);
alter table public.coupon_redemptions enable row level security;
-- (no policies: service role only)


-- ###########################################################
-- ## MIGRATION 08/32 — 2026_07_email_management.sql
-- ###########################################################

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


-- ###########################################################
-- ## MIGRATION 09/32 — 2026_07_live_chat.sql
-- ###########################################################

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


-- ###########################################################
-- ## MIGRATION 10/32 — 2026_07_lock_down_rpcs.sql
-- ###########################################################

-- ============================================================
-- Supabase's security advisor flagged that increment_discount_uses and
-- was_recently_created are SECURITY DEFINER functions callable by ANYONE
-- directly through the public REST API (/rest/v1/rpc/<fn>), with no auth
-- and completely bypassing the application's own validation. Someone could
-- call increment_discount_uses directly to burn through a limited-use
-- promo code's redemption count without ever placing an order.
--
-- A first attempt at this (revoking EXECUTE from anon/authenticated) did
-- NOT work — Postgres grants EXECUTE on newly created functions to the
-- PUBLIC pseudo-role by default, and every real role implicitly inherits
-- whatever PUBLIC has. Revoking from anon/authenticated directly doesn't
-- remove what they still get through PUBLIC. This revokes from PUBLIC too,
-- which is the piece that actually locks it down.
--
-- Safe to run more than once.
-- ============================================================

revoke execute on function public.increment_discount_uses(text) from public;
revoke execute on function public.was_recently_created(text) from public;
revoke execute on function public.increment_discount_uses(text) from anon, authenticated;
revoke execute on function public.was_recently_created(text) from anon, authenticated;

-- service_role (what the server actually uses) keeps access — revoking from
-- PUBLIC/anon/authenticated doesn't touch it.
grant execute on function public.increment_discount_uses(text) to service_role;
grant execute on function public.was_recently_created(text) to service_role;


-- ###########################################################
-- ## MIGRATION 11/32 — 2026_07_loyalty_points.sql
-- ###########################################################

-- Loyalty points — earn 1 point per $1 of net product spend (once an order is
-- actually paid), redeem at an admin-configurable dollar rate. Account holders
-- only; guest / e-transfer-without-login orders neither earn nor redeem.
-- Safe to run multiple times.

-- Points fields on orders. user_id links the order to the account that placed
-- it (null for guests); points_redeemed / points_discount record any redemption
-- applied at checkout.
alter table public.orders add column if not exists user_id         uuid;
alter table public.orders add column if not exists points_redeemed int;
alter table public.orders add column if not exists points_discount numeric;

create index if not exists orders_user_id_idx on public.orders (user_id);

-- Append-only ledger. One 'earn' and/or one 'redeem' row per order; the balance
-- is just sum(points). points is signed: earn is positive, redeem is negative.
create table if not exists public.loyalty_points (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  order_id   uuid references public.orders(id) on delete set null,
  type       text not null check (type in ('earn', 'redeem')),
  points     int  not null,
  created_at timestamptz not null default now()
);

create index if not exists loyalty_points_user_idx on public.loyalty_points (user_id);

-- Idempotency: awarding the same order twice (Stripe retries, a re-saved
-- e-transfer order) can't double-insert an earn or a redeem row.
create unique index if not exists loyalty_points_order_type_idx
  on public.loyalty_points (order_id, type);

alter table public.loyalty_points enable row level security;

-- Account holders can read their own ledger; all writes go through the service
-- role (which bypasses RLS), so there is no insert/update/delete policy.
drop policy if exists loyalty_points_select_own on public.loyalty_points;
create policy loyalty_points_select_own on public.loyalty_points
  for select using (auth.uid() = user_id);

-- Admin-configurable settings. Seeded on first run; existing values are kept.
insert into public.site_content (key, value)
values ('loyalty_enabled', '1'), ('loyalty_redeem_rate', '0.05')
on conflict (key) do nothing;


-- ###########################################################
-- ## MIGRATION 12/32 — 2026_07_loyalty_points_v2.sql
-- ###########################################################

-- Loyalty points — round 2. Builds on 2026_07_loyalty_points.sql to add:
--   • refund/cancel clawback (a 'reverse' ledger entry),
--   • signup / review / referral bonuses,
--   • redemption guardrails (minimum + max % of order),
--   • VIP earn multipliers (tiers by lifetime paid spend).
-- Safe to run multiple times.

-- 1. Ledger entry types. The original table only allowed 'earn' / 'redeem';
--    widen the check so the new bonus + reversal rows are valid.
alter table public.loyalty_points drop constraint if exists loyalty_points_type_check;
alter table public.loyalty_points
  add constraint loyalty_points_type_check
  check (type in ('earn', 'redeem', 'reverse', 'signup', 'referral', 'review', 'adjust'));

-- 2. Idempotency key for order-less awards. The existing (order_id, type)
--    unique index doesn't constrain rows whose order_id is NULL (Postgres lets
--    unlimited NULLs into a unique index), so signup/review/referral awards need
--    their own dedup key. ref examples: 'signup', 'review:<reviewId>',
--    'referral:<orderId>'.
alter table public.loyalty_points add column if not exists ref text;

-- Full (non-partial) unique index so `on conflict (user_id, ref)` upserts match
-- it. ref is NULL for order-based rows (earn/redeem/reverse) and Postgres treats
-- NULLs as distinct, so this still allows many order rows per user — it only
-- dedups the order-less bonuses (signup/review/referral) that set a ref.
create unique index if not exists loyalty_points_user_ref_idx
  on public.loyalty_points (user_id, ref);

-- 3. Referrals. Each account gets one shareable code; a referred order records
--    the code it used so the referrer can be credited once that order is paid.
create table if not exists public.loyalty_referral_codes (
  code       text primary key,
  user_id    uuid not null unique,
  created_at timestamptz not null default now()
);

alter table public.loyalty_referral_codes enable row level security;

-- A referral code is public by design (people share it), so anyone may read the
-- table to resolve a code → owner. All writes go through the service role.
drop policy if exists loyalty_referral_codes_select on public.loyalty_referral_codes;
create policy loyalty_referral_codes_select on public.loyalty_referral_codes
  for select using (true);

-- The code a customer entered at checkout (null for organic orders).
alter table public.orders add column if not exists referral_code text;

-- 4. New admin-configurable settings. Seeded on first run; existing values kept.
--    signup/review/referral bonuses in points; min_redeem is the fewest points
--    that can be spent at once; max_redeem_pct caps how much of an order points
--    may cover; tierN_threshold is lifetime paid $ to reach a tier and tierN_mult
--    is that tier's earn multiplier.
insert into public.site_content (key, value) values
  ('loyalty_earn_rate',       '1'),
  ('loyalty_signup_bonus',    '100'),
  ('loyalty_review_points',   '50'),
  ('loyalty_referral_points', '200'),
  ('loyalty_min_redeem',      '0'),
  ('loyalty_max_redeem_pct',  '50'),
  ('loyalty_tier2_threshold', '0'),
  ('loyalty_tier2_mult',      '1.25'),
  ('loyalty_tier3_threshold', '0'),
  ('loyalty_tier3_mult',      '1.5')
on conflict (key) do nothing;


-- ###########################################################
-- ## MIGRATION 13/32 — 2026_07_loyalty_points_v3.sql
-- ###########################################################

-- Loyalty points — round 3: expiration + retention emails.
-- Adds an 'expire' ledger type and a small notices table used to dedup the
-- expiry-warning and win-back emails (so a customer is never spammed).
-- Safe to run multiple times.

alter table public.loyalty_points drop constraint if exists loyalty_points_type_check;
alter table public.loyalty_points
  add constraint loyalty_points_type_check
  check (type in ('earn', 'redeem', 'reverse', 'signup', 'referral', 'review', 'adjust', 'expire'));

-- One row per (account, notice kind). marker carries context (e.g. the expiry
-- date a warning was sent for) so a fresh cycle can warn again later.
create table if not exists public.loyalty_notices (
  user_id uuid  not null,
  kind    text  not null,
  marker  text,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind)
);

alter table public.loyalty_notices enable row level security;
-- Service-role only (the crons); no policy means anon/authenticated can't read it.


-- ###########################################################
-- ## MIGRATION 14/32 — 2026_07_loyalty_referral_clawback.sql
-- ###########################################################

-- Loyalty points — referral clawback.
-- A referral bonus is credited to the *referrer's* account, not the buyer's, so
-- it can't be undone by the buyer-side 'reverse' row: the unique
-- (order_id, type) index allows only one row per type per order, and that row
-- already belongs to the buyer. Add a distinct 'reverse_referral' type so a
-- refunded/cancelled order can negate the referrer's bonus too, while keeping
-- the same (order_id, type) idempotency.
-- Safe to run multiple times.

alter table public.loyalty_points drop constraint if exists loyalty_points_type_check;
alter table public.loyalty_points
  add constraint loyalty_points_type_check
  check (type in (
    'earn', 'redeem', 'reverse', 'reverse_referral',
    'signup', 'referral', 'review', 'adjust', 'expire'
  ));


-- ###########################################################
-- ## MIGRATION 15/32 — 2026_07_missing_tables.sql
-- ###########################################################

-- ============================================================
-- 7OHYEA — missing tables migration
-- Creates tables the app code uses that were never in the original
-- schema.sql: reviews, discount_codes (+ increment_discount_uses()),
-- subscribers. Without these, reviews / promo codes / newsletter signups
-- fail silently. Safe to run more than once.
-- Paste into Supabase → SQL Editor → Run.
-- ============================================================

-- ---- REVIEWS ------------------------------------------------
create table if not exists public.reviews (
  id             uuid primary key default gen_random_uuid(),
  product_id     text not null,
  name           text not null,
  role           text,
  email          text,
  rating         numeric(2,1) not null check (rating >= 1 and rating <= 5),
  comment        text not null,
  approved       boolean not null default false,
  featured       boolean not null default false,
  verified       boolean not null default true,
  helpful_count  integer not null default 0,
  owner_reply    text,
  owner_reply_at timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists reviews_product_idx  on public.reviews (product_id);
create index if not exists reviews_approved_idx on public.reviews (approved);

alter table public.reviews enable row level security;
drop policy if exists "reviews_public_read_approved" on public.reviews;
create policy "reviews_public_read_approved"
  on public.reviews for select using (approved = true);

-- ---- DISCOUNT CODES ----------------------------------------
create table if not exists public.discount_codes (
  id          uuid primary key default gen_random_uuid(),
  code        text unique not null,
  type        text not null default 'percent' check (type in ('percent','fixed')),
  value       numeric not null default 0,
  active      boolean not null default true,
  max_uses    integer,
  uses_count  integer not null default 0,
  expires_at  timestamptz,
  created_at  timestamptz not null default now()
);
alter table public.discount_codes enable row level security;
-- (no public policy — only the server's service role reads/writes codes)

create or replace function public.increment_discount_uses(code_val text)
returns void language sql security definer as $$
  update public.discount_codes
     set uses_count = uses_count + 1
   where upper(code) = upper(code_val);
$$;

-- ---- SUBSCRIBERS (newsletter) ------------------------------
create table if not exists public.subscribers (
  id            uuid primary key default gen_random_uuid(),
  email         text unique not null,
  subscribed_at timestamptz not null default now()
);
alter table public.subscribers enable row level security;
-- (no public policy — only the server's service role reads the list)


-- ###########################################################
-- ## MIGRATION 16/32 — 2026_07_order_attribution.sql
-- ###########################################################

-- Traffic-source attribution on orders (Option A — native first-party engine).
-- Adds queryable columns so each order can be traced to its organic origin
-- (google / reddit / direct / referral, plus UTM campaign + landing page).
-- Safe to run multiple times.

alter table public.orders add column if not exists source    text;
alter table public.orders add column if not exists medium    text;
alter table public.orders add column if not exists campaign  text;
alter table public.orders add column if not exists referrer  text;
alter table public.orders add column if not exists landing   text;

-- Index the source so "orders by traffic source" reports stay fast.
create index if not exists orders_source_idx on public.orders (source);


-- ###########################################################
-- ## MIGRATION 17/32 — 2026_07_orders_drop_stripe_payment_method.sql
-- ###########################################################

-- Retire the Stripe payment method.
-- The Stripe checkout route, webhook, and verify endpoint have been deleted, so
-- nothing can write payment_method = 'stripe' any more. The crypto fix migration
-- had kept 'stripe' and 'debit' in the check constraint as legacy values; drop
-- them so the constraint states the only three methods the storefront actually
-- offers, and a stray write fails loudly instead of being accepted.
--
-- Verified safe before writing this: every order in the live table is either
-- 'etransfer' or 'card' — no row uses 'stripe' or 'debit', so tightening the
-- constraint can't invalidate existing data.
--
-- The orders.stripe_session_id / stripe_payment_intent columns are deliberately
-- left in place: dropping columns is irreversible and they cost nothing empty.
-- Safe to run multiple times.

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders
  add constraint orders_payment_method_check
  check (payment_method = any (array['card', 'etransfer', 'crypto']));


-- ###########################################################
-- ## MIGRATION 18/32 — 2026_07_orders_payment_method_crypto_fix.sql
-- ###########################################################

-- Checkout fix: the app sends payment_method 'card' | 'etransfer' | 'crypto'
-- (Stripe was dropped in favour of Square), but the original check constraint
-- only allowed 'stripe' | 'etransfer' | 'debit' — so every card and crypto order
-- failed to insert with "violates check constraint orders_payment_method_check".
-- Allow the current values (keep the legacy ones for historical rows).
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method = any (array['card','etransfer','crypto','stripe','debit']));

-- Allow 'cancelled' as a payment status so the loyalty refund/cancel clawback
-- (which reverses points on a refunded OR cancelled order) is DB-valid.
alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status = any (array['pending','paid','failed','refunded','cancelled']));


-- ###########################################################
-- ## MIGRATION 19/32 — 2026_07_orders_select_own_policy.sql
-- ###########################################################

-- Fix: signed-in customers couldn't see their own order history.
--
-- The account "Orders" tab and the order-detail page read the orders table with
-- the customer's key (the 'authenticated' role), but orders only had a
-- service-role policy — so RLS returned zero rows and every customer saw an
-- empty order history. This adds a read policy scoped to the signed-in customer:
-- they can see orders matching their account id (new orders) or their verified
-- JWT email (historical / e-transfer orders, which the account page queries by
-- email), and nothing belonging to anyone else. The service role keeps its own
-- full-access policy for all server-side work. Already applied live.

drop policy if exists orders_select_own on public.orders;
create policy orders_select_own on public.orders
  for select to authenticated
  using (
    user_id = auth.uid()
    or lower(email) = lower(auth.jwt() ->> 'email')
  );


-- ###########################################################
-- ## MIGRATION 20/32 — 2026_07_orders_tax.sql
-- ###########################################################

-- Adds tax tracking to orders, and fixes a pre-existing bug: both order-
-- creation paths (e-transfer/crypto and Stripe) already try to save
-- discount_code / discount_amount on every order, but those columns were
-- never created — so any order using a promo code was silently failing to
-- save. This adds them (safe/no-op if already present) alongside the new
-- tax column. Paste into Supabase -> SQL Editor -> Run.

alter table public.orders
  add column if not exists tax numeric not null default 0,
  add column if not exists discount_code text,
  add column if not exists discount_amount numeric not null default 0;


-- ###########################################################
-- ## MIGRATION 21/32 — 2026_07_product_cost.sql
-- ###########################################################

-- Per-product cost (your cost) so Reports can compute real profit.
alter table public.products add column if not exists cost numeric(10,2) default 0;


-- ###########################################################
-- ## MIGRATION 22/32 — 2026_07_review_features.sql
-- ###########################################################

-- Review features: Verified badge, "was this helpful" counts, and Store Owner replies.
-- Safe to run more than once (IF NOT EXISTS). Paste into Supabase → SQL Editor → Run.

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS verified       boolean     DEFAULT true,
  ADD COLUMN IF NOT EXISTS helpful_count  integer     DEFAULT 0,
  ADD COLUMN IF NOT EXISTS owner_reply    text,
  ADD COLUMN IF NOT EXISTS owner_reply_at timestamptz;

-- Existing rows: mark as verified so the badge shows on current reviews.
UPDATE public.reviews SET verified = true WHERE verified IS NULL;


-- ###########################################################
-- ## MIGRATION 23/32 — 2026_07_reviews_fullspectrum_mint.sql
-- ###########################################################

-- Reviews migrated from the old Wix site.
-- Product: fullspectrum-mint-15  ("15 mg 7OH / 40 mg Mitragynine Full Spectrum Tablet — Mint")
-- 4 reviews · avg 4.8. approved=true and verified=true so they show live immediately.
-- The old page had a review TITLE + body; since the reviews table has no title
-- column, the title is folded in as the first sentence of the comment.
-- NOTE: the old site showed only month/day (no year). Assumed 2025 — change the
-- year in the created_at values below if these reviews were from a different year.
--
-- Paste into Supabase → SQL Editor → Run.

insert into public.reviews
  (product_id, name, rating, comment, approved, featured, verified, helpful_count, owner_reply, owner_reply_at, created_at)
values
  ('fullspectrum-mint-15', 'Nadia', 5,
   'Too good. Took half and fought the urge to sleep. Beautiful euphoric feeling. It''s really strong so start low and take 1/2 hr to kick in for me.',
   true, false, true, 0, null, null, '2025-07-17'),

  ('fullspectrum-mint-15', 'Alvin S.', 4,
   'Pretty good. Feels stronger than the plain. Naturally.',
   true, false, true, 0, null, null, '2025-07-14'),

  ('fullspectrum-mint-15', 'Sheamus Pearson', 5,
   'Awesome love the mix. Love the full spectrum wit the 7 n the new pill shape fixed all my problems so another banger product just need mgm, c9 and pusdo',
   true, false, true, 1, null, null, '2025-07-04'),

  ('fullspectrum-mint-15', 'Tom', 5,
   'Great addition. These are very delightful. The proportions of this blend are spot on. A great new addition to the lineup and the mint is a nice change from all the artifical flavors. Great value and only downside is the size is a bit bulky.',
   true, false, true, 3,
   'Thanks for leaving a review Tom! Check out this latest batch, they are the same size as all our other tabs now',
   '2025-07-04', '2025-07-02');


-- ###########################################################
-- ## MIGRATION 24/32 — 2026_07_security_harden_rpc_execute.sql
-- ###########################################################

-- Security hardening flagged by the Supabase linter (and applied live).
--
-- increment_discount_uses / was_recently_created are SECURITY DEFINER helpers
-- that are only ever called server-side via the service role. An earlier
-- lockdown (2026_07_lock_down_rpcs.sql) revoked EXECUTE from anon/authenticated
-- but not from PUBLIC — and PUBLIC still covers those roles, so the functions
-- stayed callable at /rest/v1/rpc/... by anyone. Revoke PUBLIC properly here.
-- The service role keeps EXECUTE, so checkout is unaffected.
--
-- Also pins handle_updated_at()'s search_path (mutable-search_path warning).
-- Safe to run multiple times.

revoke execute on function public.increment_discount_uses(text) from public, anon, authenticated;
revoke execute on function public.was_recently_created(text)    from public, anon, authenticated;

alter function public.handle_updated_at() set search_path = '';


-- ###########################################################
-- ## MIGRATION 25/32 — 2026_08_admin_rate_limit.sql
-- ###########################################################

-- Durable admin login rate limiting.
-- The limiter used to be a Map in process memory. On Vercel each invocation can
-- land on a different (often cold-started) instance, so the 5-attempts / 15-min
-- lockout was per-instance rather than global — an attacker spreading requests
-- across enough instances effectively reset the counter each time.
--
-- Moving the buckets into Postgres makes the window shared by every instance.
-- The check-and-increment happens inside one plpgsql function under a row lock
-- so two simultaneous attempts can't both read "4 attempts" and both pass.
-- Safe to run multiple times.

create table if not exists public.rate_limits (
  key          text primary key,
  count        int not null default 0,
  first_at     timestamptz not null default now(),
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);

-- Lets the cleanup below use an index instead of scanning.
create index if not exists rate_limits_updated_at_idx on public.rate_limits (updated_at);

-- Service-role only: every caller is a server route using the service key.
-- RLS on with no policy = anon/authenticated can read nothing.
alter table public.rate_limits enable row level security;

-- Returns whether this key is currently blocked, incrementing its counter as a
-- side effect. Mirrors the previous in-memory semantics exactly:
--   • locked and still inside the lockout  → blocked
--   • no bucket / window elapsed / lockout just expired → fresh window, allowed
--   • otherwise increment; over the cap → start a lockout and block
create or replace function public.check_rate_limit(
  p_key        text,
  p_max        int,
  p_window_ms  bigint,
  p_lockout_ms bigint
) returns table (blocked boolean, retry_after_sec int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now    timestamptz := now();
  v_window interval    := make_interval(secs => p_window_ms  / 1000.0);
  v_lock   interval    := make_interval(secs => p_lockout_ms / 1000.0);
  r        public.rate_limits%rowtype;
begin
  -- Ensure the row exists, then take a row lock so concurrent attempts on the
  -- same key serialize instead of interleaving read-modify-write.
  insert into public.rate_limits (key, count, first_at, updated_at)
  values (p_key, 0, v_now, v_now)
  on conflict (key) do nothing;

  select * into r from public.rate_limits where key = p_key for update;

  if r.locked_until is not null and v_now < r.locked_until then
    return query select true, ceil(extract(epoch from (r.locked_until - v_now)))::int;
    return;
  end if;

  if r.locked_until is not null or v_now - r.first_at > v_window then
    update public.rate_limits
       set count = 1, first_at = v_now, locked_until = null, updated_at = v_now
     where key = p_key;
    return query select false, 0;
    return;
  end if;

  update public.rate_limits
     set count = count + 1, updated_at = v_now
   where key = p_key
  returning * into r;

  if r.count > p_max then
    update public.rate_limits
       set locked_until = v_now + v_lock, updated_at = v_now
     where key = p_key;
    return query select true, ceil(extract(epoch from v_lock))::int;
    return;
  end if;

  return query select false, 0;
end $$;

-- Called after a successful login so a legitimate user isn't left mid-window.
create or replace function public.clear_rate_limit(p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.rate_limits where key = p_key;
$$;

-- Drop buckets nobody has touched in a day, so the table can't grow without
-- bound off spoofed-IP keys.
create or replace function public.prune_rate_limits()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.rate_limits
   where updated_at < now() - interval '1 day'
     and (locked_until is null or locked_until < now());
$$;

-- These are security definer, so they must not be callable by anon/authenticated
-- clients. Revoking from PUBLIC does NOT cover both, contrary to what this
-- comment used to claim: Supabase's default privileges grant anon and
-- authenticated explicitly at creation and those grants survive a PUBLIC revoke.
-- Leaving clear_rate_limit exposed let anyone reset their own counter, which made
-- admin-login brute-force protection a no-op. See 2026_08_lock_down_rpcs_v2.sql.
revoke execute on function public.check_rate_limit(text, int, bigint, bigint) from public, anon, authenticated;
revoke execute on function public.clear_rate_limit(text) from public, anon, authenticated;
revoke execute on function public.prune_rate_limits() from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, int, bigint, bigint) to service_role;
grant execute on function public.clear_rate_limit(text) to service_role;
grant execute on function public.prune_rate_limits() to service_role;


-- ###########################################################
-- ## MIGRATION 26/32 — 2026_08_blog_post_image.sql
-- ###########################################################

-- Article image for blog posts.
--
-- Until now the picture at the top of an article came from BLOG_IMAGES in
-- src/lib/blogImages.ts, a hardcoded map keyed by post id. That works for the
-- six posts shipped in the codebase and not at all for a post written in
-- /admin: a new article had no entry, so it fell back to the default photo and
-- the owner could not change it without a developer and a deploy — the same
-- gap products.img closed for the shop.
--
-- Nullable on purpose. NULL means "no image chosen", which keeps the existing
-- id-keyed map working as the fallback for the six original posts rather than
-- forcing a backfill that would freeze their pictures into the database.

alter table public.blog_posts add column if not exists img text;

comment on column public.blog_posts.img is
  'Article image. A /path in public/ or an absolute Supabase Storage URL. NULL falls back to BLOG_IMAGES in src/lib/blogImages.ts.';


-- ###########################################################
-- ## MIGRATION 27/32 — 2026_08_error_log.sql
-- ###########################################################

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


-- ###########################################################
-- ## MIGRATION 28/32 — 2026_08_lock_down_rpcs_v2.sql
-- ###########################################################

-- ============================================================
-- Close the SECURITY DEFINER RPC hole a second time — properly, and for every
-- function rather than a hand-listed few.
--
-- 2026_07_lock_down_rpcs.sql fixed increment_discount_uses and
-- was_recently_created. Every SECURITY DEFINER function added AFTER it
-- (check_rate_limit, clear_rate_limit, record_error, reserve_stock,
-- release_stock, prune_error_log, prune_rate_limits) wrote only
--
--     revoke execute on function f from public;
--
-- and was left callable by anon. Verified against the live ACLs, which read
-- `postgres=X/postgres | anon=X/postgres | authenticated=X/postgres | ...`.
--
-- WHY `revoke ... from public` IS NOT ENOUGH ON SUPABASE
-- Supabase ships `alter default privileges in schema public grant all on
-- functions to anon, authenticated, service_role`. So a new function gets
-- EXPLICIT per-role grants at creation time, on top of the PUBLIC default.
-- Revoking PUBLIC removes the `=X/` entry and leaves `anon=X/` untouched.
-- Both halves are required: revoke from PUBLIC *and* from the named roles.
-- (The reverse is also true, which is what the 2026_07 migration's comment
-- describes — revoking only the named roles leaves the PUBLIC grant.)
--
-- WHAT WAS REACHABLE with nothing but the anon key that ships in the browser
-- bundle, via POST /rest/v1/rpc/<fn>, bypassing every application check:
--   • clear_rate_limit  — reset your own counter, which turns admin-login
--                         brute-force protection into a no-op. Worst of these.
--   • release_stock     — invent inventory, so the shop sells what it doesn't have.
--   • reserve_stock     — drain any product to zero. Denial of inventory.
--   • record_error      — forge error_log rows, and since the caller controls the
--                         fingerprint, bypass the one-alert-per-hour dedup to
--                         flood ADMIN_EMAIL.
--   • prune_error_log   — delete the error trail, i.e. the audit record.
--   • prune_rate_limits — wipe all rate-limit state at once.
--   • check_rate_limit  — burn someone else's budget under a guessed key.
--
-- Done as a loop, not a list, because the list approach has now failed twice:
-- a new SECURITY DEFINER function is exposed by default, and remembering the
-- incantation per-migration is exactly the step that keeps getting missed. This
-- revokes from every SECURITY DEFINER function in `public`. That is correct here
-- because all of them are server-only, called with the service-role key.
--
-- If a future function genuinely must be callable by anon, add it to the
-- allowlist below rather than skipping the loop — and re-grant it explicitly, so
-- the exposure is a deliberate line in a migration instead of a default.
--
-- service_role is never revoked, so the application is unaffected.
-- Safe to run more than once.
-- ============================================================

do $$
declare
  fn record;
  -- Functions intentionally reachable by anon/authenticated. Empty today.
  allowlist text[] := array[]::text[];
begin
  for fn in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.prosecdef                      -- SECURITY DEFINER only
      and not (p.proname = any (allowlist))
  loop
    execute format('revoke execute on function %s from public', fn.sig);
    execute format('revoke execute on function %s from anon, authenticated', fn.sig);
    execute format('grant  execute on function %s to service_role', fn.sig);
    raise notice 'locked down %', fn.sig;
  end loop;
end $$;

-- Stop the recurrence at the source: make the default for FUTURE functions
-- service-role-only, so a new SECURITY DEFINER function is not born public.
-- Applies to functions created by `postgres` (what the SQL editor and the MCP
-- both use) in this schema.
alter default privileges for role postgres in schema public
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

-- Assert the outcome, so a silent partial application can't pass as success.
do $$
declare leaked text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
    into leaked
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prokind = 'f'
    and p.prosecdef
    and has_function_privilege('anon', p.oid, 'execute');

  if leaked is not null then
    raise exception 'SECURITY DEFINER functions still executable by anon: %', leaked;
  end if;
end $$;


-- ###########################################################
-- ## MIGRATION 29/32 — 2026_08_order_cancel.sql
-- ###########################################################

-- Cancelling an order: give back stock, reverse loyalty, and refund the label.
--
-- Two gaps this closes.
--
-- 1. There was no way to record which Shippo transaction produced a label, so a
--    bought label could never be refunded. buyLabel() returned the tracking
--    number and dropped the transaction id, which is the only handle Shippo's
--    /refunds/ endpoint accepts. An unrefunded unused label is real money — the
--    postage is already paid.
--
-- 2. Cancelling could not release stock, because the orders PATCH keyed the
--    release off payment_status = 'cancelled' while the admin panel writes
--    fulfillment_status = 'cancelled'. The column that constraint allows and the
--    column the UI sets were different ones, so the release never fired.

alter table public.orders add column if not exists label_txn    text;
alter table public.orders add column if not exists label_refund text;

comment on column public.orders.label_txn is
  'Shippo (or ClickShip) transaction id for the purchased label. Required to refund it.';
comment on column public.orders.label_refund is
  'Label refund state: queued | success | error | not_applicable. Null = never requested.';

-- fulfillment_status has no check constraint, so 'cancelled' is already legal.
-- payment_status already permits 'cancelled' (2026_07_orders_payment_method_crypto_fix),
-- which is why the dead branch looked plausible. Left as-is: the app now treats
-- fulfillment_status as the cancel signal, and narrowing a constraint on live
-- data buys nothing here.

-- Finding a cancelled order's label to chase a refund by hand.
create index if not exists orders_label_refund_idx
  on public.orders (label_refund)
  where label_refund is not null;


-- ###########################################################
-- ## MIGRATION 30/32 — 2026_08_order_shipping_method.sql
-- ###########################################################

-- Record which shipping service the customer actually chose and paid for.
--
-- The customer picks a carrier and service at checkout ("Canada Post · Expedited
-- Parcel, $18.85") and is charged for it, but nothing was stored: validateShipping()
-- worked the label out from the matched rate and priceOrder() discarded it. So at
-- ship time the admin panel had no idea what had been sold and asked again from
-- scratch — with nothing stopping a $15 UPS label being bought against a $18.85
-- Canada Post sale, and the shipped email then naming a carrier the customer never
-- picked.
--
-- Separate from orders.carrier, which records what was ACTUALLY shipped once a
-- label is bought. Keeping both is the point: the gap between them is how you
-- notice a substitution.

alter table public.orders add column if not exists shipping_method text;

comment on column public.orders.shipping_method is
  'Carrier + service the customer chose at checkout, e.g. "Canada Post · Expedited Parcel". Compare with orders.carrier, which is what actually shipped.';


-- ###########################################################
-- ## MIGRATION 31/32 — 2026_08_rls_initplan_perf.sql
-- ###########################################################

-- Performance: stop re-evaluating auth.*() once per row in RLS policies.
--
-- Supabase's linter (auth_rls_initplan) flagged orders_select_own and
-- loyalty_points_select_own. Called bare, auth.uid() / auth.jwt() are treated as
-- volatile and re-run for every candidate row; wrapping them in a scalar
-- subquery lets Postgres evaluate them once per statement as an InitPlan. Same
-- semantics, materially cheaper as the tables grow.
--
-- Policy logic is unchanged from 2026_07_orders_select_own_policy.sql and
-- 2026_07_loyalty_points.sql — only the auth call sites are wrapped.
-- Safe to run multiple times.

drop policy if exists orders_select_own on public.orders;
create policy orders_select_own on public.orders
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or lower(email) = lower((select auth.jwt() ->> 'email'))
  );

drop policy if exists loyalty_points_select_own on public.loyalty_points;
create policy loyalty_points_select_own on public.loyalty_points
  for select using ((select auth.uid()) = user_id);


-- ###########################################################
-- ## MIGRATION 32/32 — 2026_08_stock_reservation.sql
-- ###########################################################

-- Inventory: atomic stock reservation.
--
-- products.stock existed but nothing ever read or wrote it, so the store could
-- accept unlimited orders for something it had run out of. Checking then
-- updating from application code isn't enough: two simultaneous orders for the
-- last unit would both read "1 available" and both succeed. The check and the
-- decrement have to happen inside one transaction, under a row lock.
--
-- stock IS NULL means "untracked / unlimited" and is left alone, so this is
-- inert for any product the owner hasn't given a count.
-- Safe to run multiple times.

-- Reserve stock for an order. p_items is [{"id": "...", "units": N}, ...] where
-- units is the real unit count (qty x pack), not the number of line items.
-- Returns ok=false plus the offending product if any line can't be satisfied,
-- having changed nothing.
create or replace function public.reserve_stock(p_items jsonb)
returns table (ok boolean, failed_id text, available int)
language plpgsql
security definer
set search_path = public
as $$
declare
  it     record;
  cur    int;
  exists_row boolean;
begin
  -- Pass 1: lock and verify. Items are aggregated by product first — the same
  -- product can appear on more than one line (different pack sizes), and
  -- checking the lines separately would let their combined total exceed stock.
  -- Ordered by id so two concurrent orders lock in the same sequence and can't
  -- deadlock against each other.
  for it in
    select (e->>'id')::text as id, sum((e->>'units')::int) as units
    from jsonb_array_elements(p_items) e
    group by 1
    order by 1
  loop
    select p.stock, true into cur, exists_row
    from public.products p where p.id = it.id
    for update;

    if not found then
      return query select false, it.id, 0;
      return;
    end if;

    if cur is null then continue; end if;        -- untracked product
    if cur < it.units then
      return query select false, it.id, cur;     -- nothing has been decremented
      return;
    end if;
  end loop;

  -- Pass 2: apply. Every row involved is already locked by this transaction, so
  -- no one can slip in between the check above and this update.
  for it in
    select (e->>'id')::text as id, sum((e->>'units')::int) as units
    from jsonb_array_elements(p_items) e
    group by 1
  loop
    update public.products
       set stock = stock - it.units
     where id = it.id and stock is not null;
  end loop;

  return query select true, null::text, null::int;
end $$;

-- Give stock back when an order is cancelled or refunded. Deliberately has no
-- idempotency guard of its own: the caller only invokes it on a status
-- transition into cancelled/refunded, and orders.payment_status can't
-- re-enter the same state twice without passing through another first.
create or replace function public.release_stock(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare it record;
begin
  for it in
    select (e->>'id')::text as id, sum((e->>'units')::int) as units
    from jsonb_array_elements(p_items) e
    group by 1
    order by 1
  loop
    update public.products
       set stock = stock + it.units
     where id = it.id and stock is not null;
  end loop;
end $$;

-- Lock these down. BOTH halves are required on Supabase: revoking PUBLIC clears
-- the `=X/` ACL entry, but Supabase's default privileges also grant anon and
-- authenticated EXPLICITLY at creation, and those grants survive a PUBLIC
-- revoke. Naming only `public` here is what left these callable by anyone
-- holding the browser's anon key — see 2026_08_lock_down_rpcs_v2.sql.
revoke execute on function public.reserve_stock(jsonb) from public, anon, authenticated;
revoke execute on function public.release_stock(jsonb) from public, anon, authenticated;
grant execute on function public.reserve_stock(jsonb) to service_role;
grant execute on function public.release_stock(jsonb) to service_role;
