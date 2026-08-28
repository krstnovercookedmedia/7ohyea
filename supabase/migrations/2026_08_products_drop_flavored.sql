-- Remove "flavored" from customer-facing product copy.
--
-- Owner's call, 2026-08-28: the word does not belong on a store that sells
-- "for analytical and research use only, not for human consumption". Flavour is
-- a claim about eating something, and it sat directly beneath that disclaimer
-- on every product card.
--
-- ## Why this is a migration and not just a code change
--
-- `products.sub` is a COLUMN, editable in /admin → Products. `src/lib/products.ts`
-- is only the bootstrap array the site falls back to when the database is
-- unreachable, and CLAUDE.md already records that it is stale relative to the
-- live table. Editing the array alone changes nothing a customer sees.
--
-- ## Why a regex rather than listing the rows
--
-- The live values are not knowable from here (the sandbox has no egress to
-- Supabase), and several were edited in /admin after the seed was written. The
-- pattern strips the suffix wherever it appears and leaves everything else
-- alone, so it works against whatever the rows actually say.
--
-- Idempotent: re-running matches nothing the second time.

-- The subtitle, where it was formatted as "Mid strength · flavored".
update public.products
   set sub = trim(regexp_replace(sub, '\s*[·|,-]\s*flavou?red\s*$', '', 'i')),
       updated_at = now()
 where sub ~* '[·|,-]\s*flavou?red\s*$';

-- Any remaining standalone use in the subtitle, blurb or name. Kept separate
-- from the rule above because it must not leave a dangling separator behind:
-- "Mid strength ·" is worse than the word it removed.
update public.products
   set sub   = nullif(trim(regexp_replace(coalesce(sub, ''),   '\s*flavou?red\s*', ' ', 'gi')), ''),
       blurb = nullif(trim(regexp_replace(coalesce(blurb, ''), '\s*flavou?red\s*', ' ', 'gi')), ''),
       name  = trim(regexp_replace(name, '\s*flavou?red\s*', ' ', 'gi')),
       updated_at = now()
 where sub ~* 'flavou?red' or blurb ~* 'flavou?red' or name ~* 'flavou?red';

-- Page copy the owner edits in /admin → Page content lives here rather than in
-- the products table, so it needs the same sweep.
update public.site_content
   set value = regexp_replace(value, '\s*flavou?red\s*', ' ', 'gi'),
       updated_at = now()
 where value ~* 'flavou?red';

-- Deliberately NOT touched:
--
--   * `reviews.comment` — customers wrote those words. Editing a review to say
--     something the reviewer did not say is falsifying testimony, and several
--     of them discuss taste in their own terms. If any have to go, they should
--     be unpublished in /admin, not silently rewritten.
--   * `/product-page/7oh-30mg-single-tablet-assorted-fruit-flavors` in
--     src/lib/redirects.ts — that is the old Wix URL Google still has indexed.
--     It is matched, not displayed, and changing it breaks the redirect.

-- What is left, so a partial run is visible rather than assumed.
do $$
declare n int;
begin
  select count(*) into n from public.products where sub ~* 'flavou?red' or blurb ~* 'flavou?red' or name ~* 'flavou?red';
  raise notice 'products still mentioning flavoured: %', n;
  select count(*) into n from public.site_content where value ~* 'flavou?red';
  raise notice 'site_content rows still mentioning flavoured: %', n;
  select count(*) into n from public.reviews where comment ~* 'flavou?r';
  raise notice 'reviews mentioning flavour (left alone on purpose): %', n;
end $$;
