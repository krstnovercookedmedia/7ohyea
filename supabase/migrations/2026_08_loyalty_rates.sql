-- Loyalty economics: 1% back at ten times the resolution, and a 1-point review.
--
-- Three things are being fixed here.
--
-- 1. THE RETURN (owner's decision, 2026-08-14): 1% back, down from 5%.
--    The return is earn_rate x redeem_rate. Both are now 0.10:
--      $10 spent -> 1 point -> $0.10 back  = 1%
--    The alternative was earn 0.02 at $0.50 a point, the same 1% but with
--    awardOrderPoints() flooring every order under $50 to zero points -- the
--    program would have been invisible on a $27 three-pack. Smaller points, not
--    fewer of them. Free to do now because the ledger is empty; revaluing every
--    balance would not be free later.
--
-- 2. THE POINT-DENOMINATED BONUSES ARE RESCALED to hold their dollar value.
--    Points are worth a fifth of what they were, so leaving these counts alone
--    would have quietly cut each bonus by 80%:
--      signup   10 -> 50  points, still $5
--      referral 20 -> 100 points, still $10
--    Nobody asked to cut those, and the migration email drafted in LAUNCH.md
--    promises new accounts "$5 off" in as many words.
--    review_points is set to 1 as instructed, which at the new rate is $0.10
--    rather than the $0.50 it meant when 5 points was the setting.
--
-- 3. THE SEEDS WERE STALE, which is the most dangerous part.
--    2026_07_loyalty_points_v2.sql seeds with `on conflict do nothing`, so its
--    values applied on first run only; everything since was changed through
--    /admin and never written back. That file still says earn_rate 1 (a 50%
--    return), review 50 points, signup 100, referral 200. Replaying the
--    migrations onto a fresh project -- the documented recovery path -- would
--    have built a store giving away half its revenue, silently.
--
--    So this migration `update`s rather than inserting: it is the authoritative
--    statement of the live configuration, and re-running it is idempotent.
--    Keep it in step whenever a rate is changed through /admin.

-- Insert first so a fresh project has rows to update, then set every value.
insert into public.site_content (key, value) values
  ('loyalty_enabled',         '1'),
  ('loyalty_earn_rate',       '0.1'),
  ('loyalty_redeem_rate',     '0.1'),
  ('loyalty_signup_bonus',    '50'),
  ('loyalty_review_points',   '1'),
  ('loyalty_referral_points', '100'),
  ('loyalty_min_redeem',      '0'),
  ('loyalty_max_redeem_pct',  '50'),
  ('loyalty_tier2_threshold', '0'),
  ('loyalty_tier2_mult',      '1.25'),
  ('loyalty_tier3_threshold', '0'),
  ('loyalty_tier3_mult',      '1.5')
on conflict (key) do nothing;

update public.site_content set value = '1'   where key = 'loyalty_enabled';
update public.site_content set value = '0.1' where key = 'loyalty_earn_rate';
update public.site_content set value = '0.1' where key = 'loyalty_redeem_rate';
update public.site_content set value = '50'  where key = 'loyalty_signup_bonus';
update public.site_content set value = '1'   where key = 'loyalty_review_points';
update public.site_content set value = '100' where key = 'loyalty_referral_points';
update public.site_content set value = '0'   where key = 'loyalty_min_redeem';
update public.site_content set value = '50'  where key = 'loyalty_max_redeem_pct';
-- VIP tiers stay off; a zero threshold means every account sits at multiplier 1.
update public.site_content set value = '0'   where key = 'loyalty_tier2_threshold';
update public.site_content set value = '0'   where key = 'loyalty_tier3_threshold';

-- Fails loudly rather than reporting success on a partial apply. The product of
-- the two rates is the number that matters, so it is asserted as such.
do $$
declare
  earn   numeric := (select value::numeric from public.site_content where key = 'loyalty_earn_rate');
  redeem numeric := (select value::numeric from public.site_content where key = 'loyalty_redeem_rate');
  review numeric := (select value::numeric from public.site_content where key = 'loyalty_review_points');
begin
  if earn * redeem <> 0.01 then
    raise exception 'loyalty return is %%, expected 1%% (earn % x redeem %)',
      round(earn * redeem * 100, 3), earn, redeem;
  end if;
  if review <> 1 then
    raise exception 'loyalty_review_points is %, expected 1', review;
  end if;
end $$;
