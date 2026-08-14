-- Loyalty economics: 1% back, and a 1-point review reward.
--
-- Two things are being fixed here.
--
-- 1. THE RATES CHANGE (owner's decision, 2026-08-14).
--    Points redeem at $0.50 each, so the earn rate is what sets the return:
--      earn 0.10/$1 -> $10 spent = 1 point = $0.50 back = 5%
--      earn 0.02/$1 -> $50 spent = 1 point = $0.50 back = 1%   <- new
--    Review reward drops from 5 points ($2.50) to 1 point ($0.50).
--
--    Note the granularity this leaves: awardOrderPoints() floors the result, so
--    an order under $50 of net product spend earns nothing at all. If that turns
--    out to be too coarse, the fix is to make points smaller rather than to earn
--    more of them -- redeem_rate 0.10 with earn_rate 0.10 is the same 1% with
--    ten times the resolution ($10 = 1 point = $0.10). That revalues every
--    existing balance, which is free today (the ledger is empty) and is not free
--    once real customers hold points.
--
-- 2. THE SEEDS WERE STALE, which is the more dangerous half.
--    2026_07_loyalty_points_v2.sql seeds with `on conflict do nothing`, so the
--    values it names were only ever used on first run; everything since was
--    changed through /admin and never written back. That file still says
--    earn_rate 1 (a 50% return), review 50 points ($25), signup 100 ($50),
--    referral 200 ($100). Replaying the migrations onto a fresh project -- the
--    documented disaster-recovery path -- would have produced a store giving
--    away half its revenue, with nothing to signal it.
--
--    So this migration `update`s rather than inserting: it is the authoritative
--    statement of the live configuration, and re-running it is idempotent.

-- Insert first so a fresh project has rows to update, then set every value.
insert into public.site_content (key, value) values
  ('loyalty_enabled',         '1'),
  ('loyalty_earn_rate',       '0.02'),
  ('loyalty_redeem_rate',     '0.5'),
  ('loyalty_signup_bonus',    '10'),
  ('loyalty_review_points',   '1'),
  ('loyalty_referral_points', '20'),
  ('loyalty_min_redeem',      '0'),
  ('loyalty_max_redeem_pct',  '50'),
  ('loyalty_tier2_threshold', '0'),
  ('loyalty_tier2_mult',      '1.25'),
  ('loyalty_tier3_threshold', '0'),
  ('loyalty_tier3_mult',      '1.5')
on conflict (key) do nothing;

update public.site_content set value = '0.02' where key = 'loyalty_earn_rate';
update public.site_content set value = '1'    where key = 'loyalty_review_points';

-- The rest are restated so a replay can't resurrect the old seeds. These are
-- the values the store is running on; changing them is an /admin edit, and this
-- file should be updated to match when they change.
update public.site_content set value = '1'   where key = 'loyalty_enabled';
update public.site_content set value = '0.5' where key = 'loyalty_redeem_rate';
update public.site_content set value = '10'  where key = 'loyalty_signup_bonus';
update public.site_content set value = '20'  where key = 'loyalty_referral_points';
update public.site_content set value = '0'   where key = 'loyalty_min_redeem';
update public.site_content set value = '50'  where key = 'loyalty_max_redeem_pct';
-- VIP tiers stay off; a zero threshold means every account sits at multiplier 1.
update public.site_content set value = '0'   where key = 'loyalty_tier2_threshold';
update public.site_content set value = '0'   where key = 'loyalty_tier3_threshold';

-- Fails loudly rather than reporting success on a partial apply.
do $$
declare bad text;
begin
  select string_agg(key || '=' || value, ', ')
    into bad
  from public.site_content
  where (key = 'loyalty_earn_rate'     and value <> '0.02')
     or (key = 'loyalty_review_points' and value <> '1')
     or (key = 'loyalty_redeem_rate'   and value <> '0.5');
  if bad is not null then
    raise exception 'loyalty rates not applied: %', bad;
  end if;
end $$;
