-- Loyalty economics: 1% back, points worth $0.50, a 1-point review reward.
--
-- Two things are being fixed here.
--
-- 1. THE RETURN (owner's decision, 2026-08-14): 1% back, down from 5%.
--    The return is earn_rate x redeem_rate:
--      earn 0.02/$1 x $0.50 a point = 1%     ($50 spent -> 1 point -> $0.50)
--    It was earn 0.1 x $0.50 = 5%, which is high for retail and was never a
--    deliberate choice.
--
--    KNOWN AND ACCEPTED: awardOrderPoints() floors the earned amount, so an
--    order under $50 of net product spend earns nothing at all -- a $27
--    three-pack gives zero points. The alternative that avoids this is a smaller
--    point (earn 0.1 x $0.10 = the same 1% with ten times the resolution); it
--    was considered and rejected in favour of keeping a point worth $0.50. Do
--    not "fix" the flooring by raising earn_rate: that changes the return, which
--    is the number that was actually decided.
--
-- 2. THE SEEDS WERE STALE, which is the more dangerous half.
--    2026_07_loyalty_points_v2.sql seeds with `on conflict do nothing`, so its
--    values applied on first run only; everything since was changed through
--    /admin and never written back. That file still says earn_rate 1 (a 50%
--    return), review 50 points ($25), signup 100 ($50), referral 200 ($100).
--    Replaying the migrations onto a fresh project -- the documented recovery
--    path -- would have built a store giving away half its revenue, silently.
--
--    So this migration `update`s rather than inserting: it is the authoritative
--    statement of the live configuration, and re-running it is idempotent.
--    Keep it in step whenever a rate is changed through /admin.
--
-- NOTE FOR ANY FUTURE redeem_rate CHANGE: the bonuses below are stored as point
-- COUNTS, so changing what a point is worth silently revalues every one of them.
-- Restate them in the same edit or they all quietly change value.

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

update public.site_content set value = '1'    where key = 'loyalty_enabled';
update public.site_content set value = '0.02' where key = 'loyalty_earn_rate';
update public.site_content set value = '0.5'  where key = 'loyalty_redeem_rate';
update public.site_content set value = '10'   where key = 'loyalty_signup_bonus';   -- $5
update public.site_content set value = '1'    where key = 'loyalty_review_points';  -- $0.50
update public.site_content set value = '20'   where key = 'loyalty_referral_points';-- $10
update public.site_content set value = '0'    where key = 'loyalty_min_redeem';
update public.site_content set value = '50'   where key = 'loyalty_max_redeem_pct';
-- VIP tiers stay off; a zero threshold means every account sits at multiplier 1.
update public.site_content set value = '0'    where key = 'loyalty_tier2_threshold';
update public.site_content set value = '0'    where key = 'loyalty_tier3_threshold';

-- Fails loudly rather than reporting success on a partial apply. The product of
-- the two rates is the number that was decided, so it is asserted as such.
do $$
declare
  earn   numeric := (select value::numeric from public.site_content where key = 'loyalty_earn_rate');
  redeem numeric := (select value::numeric from public.site_content where key = 'loyalty_redeem_rate');
  review numeric := (select value::numeric from public.site_content where key = 'loyalty_review_points');
begin
  if earn * redeem <> 0.01 then
    -- No literal percent signs in this message. In PL/pgSQL `%%` is an escaped
    -- percent, not a placeholder, so writing "1%%" alongside three arguments
    -- raises 42601 "too many parameters specified for RAISE" at compile time —
    -- which aborts the whole batch before any of the updates above commit.
    raise exception 'loyalty return is % (expected 0.01, i.e. 1 percent): earn % x redeem %',
      earn * redeem, earn, redeem;
  end if;
  if redeem <> 0.5 then
    raise exception 'loyalty_redeem_rate is %, expected 0.5 -- if this changed on purpose, restate the point-denominated bonuses too', redeem;
  end if;
  if review <> 1 then
    raise exception 'loyalty_review_points is %, expected 1', review;
  end if;
end $$;
