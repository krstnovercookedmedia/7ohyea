-- Promotions: a start date, so a code can be scheduled instead of only expired.
--
-- `discount_codes` had `expires_at` and nothing at the other end, so the only
-- way to run a sale that begins on a date was to create the code on the morning
-- it started — by hand, on the day, or it discounted orders early. A code could
-- be created in advance only by leaving it inactive and remembering to flip the
-- switch, which is the same manual step wearing a different hat.
--
-- NULL means "live now", mirroring how NULL `expires_at` already means "never
-- ends". Every existing code therefore keeps working untouched.
alter table public.discount_codes
  add column if not exists starts_at timestamptz;

-- min_order: adding the column the code has always read.
--
-- `coupons.ts` gates on `data.min_order` ("this code works on orders over $X"),
-- and no migration ever created it — so the check silently never fired, and the
-- COMEBACK5 seed in 2026_07_abandoned_carts.sql inserts a column that does not
-- exist, which fails outright when the migrations are replayed onto a fresh
-- project. One line closes both.
alter table public.discount_codes
  add column if not exists min_order numeric;

-- Index for the storefront's lookup: every checkout that carries a code does a
-- single equality read on `code`, which the unique constraint already covers.
-- The admin list is the ordered read, and it is small. Nothing more is needed —
-- noted so the absence reads as a decision rather than an oversight.

comment on column public.discount_codes.starts_at is
  'When the code becomes usable. NULL = immediately. Enforced in validateDiscount.';
comment on column public.discount_codes.min_order is
  'Minimum pre-discount subtotal, in dollars. NULL = no minimum.';

-- Verify: both columns present, and no existing code accidentally scheduled
-- into the future by the migration itself.
do $$
declare missing text;
begin
  select string_agg(c, ', ') into missing
  from (values ('starts_at'), ('min_order')) as t(c)
  where not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'discount_codes' and column_name = t.c
  );
  if missing is not null then
    raise exception 'discount_codes is missing: %', missing;
  end if;

  if exists (select 1 from public.discount_codes where starts_at is not null) then
    raise exception 'starts_at should be NULL on every pre-existing code';
  end if;
end $$;
