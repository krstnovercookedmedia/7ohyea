-- Repair: review photo URLs whose files reached Storage under different names.
--
-- WHAT HAPPENED. Four review photos were uploaded to the `review-images` bucket
-- by hand and arrived with their hyphens stripped — `berrycherry15riv1.webp`
-- where the review row carried `berry-cherry-15-riv-1.webp`. The bucket was
-- public and the files were there; every URL just 404'd. Supabase did not do
-- this: an object uploaded through the site's own route in the same bucket
-- (`review-207fcad9dd.webp`) kept its hyphen, so the names were mangled on the
-- way in, most likely when the files were saved from a chat client.
--
-- HOW THIS MATCHES. On the filename with hyphens removed, rather than on the
-- stripped names spelled out. That way the same statement also repairs the
-- reverse — files re-uploaded later under the proper names — and does nothing
-- once the two already agree. Verified both directions against Postgres 16.
--
-- A URL with no match in the bucket is left exactly as it is. A genuinely
-- missing photo must not be silently repointed at a near-neighbour: that would
-- put someone else's picture on a stranger's review.
--
-- The stripped names still satisfy isOwnReviewImage() in src/lib/reviewUpload.ts
-- (`^[a-z0-9][a-z0-9-]*\.webp$`), so nothing rejects them on re-validation —
-- they are ugly, not invalid, and renaming the objects is optional.
--
-- Safe to run more than once: the final predicate skips rows already correct.

do $$
begin
  -- Guarded so a replay outside Supabase is a no-op rather than an error;
  -- storage.objects exists on every Supabase project but not on plain Postgres.
  if to_regclass('storage.objects') is null then
    raise notice 'storage.objects not present — skipping review image repair';
    return;
  end if;

  update public.reviews r
     set images = f.fixed
    from (
      select r2.id,
             array_agg(coalesce(m.url, e.u) order by e.ord) as fixed
        from public.reviews r2
        cross join lateral unnest(r2.images) with ordinality as e(u, ord)
        left join lateral (
          select 'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/' || o.name as url
            from storage.objects o
           where o.bucket_id = 'review-images'
             and replace(o.name, '-', '') = replace(split_part(e.u, '/review-images/', 2), '-', '')
           order by o.name
           limit 1
        ) m on true
       where coalesce(array_length(r2.images, 1), 0) > 0
       group by r2.id
    ) f
   where r.id = f.id
     and r.images is distinct from f.fixed;
end $$;

-- Check: every URL below should name a file that exists in the bucket.
--   select r.name, u as url,
--          exists (select 1 from storage.objects o
--                  where o.bucket_id = 'review-images'
--                    and o.name = split_part(u, '/review-images/', 2)) as file_exists
--     from public.reviews r, unnest(r.images) as u
--    order by file_exists, r.name;
