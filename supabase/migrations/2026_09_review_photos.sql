-- The 19 customer photos from the Wix reviews.
--
-- 🔴 UPLOAD THE FILES FIRST. Every URL below points at an object in the
-- `review-images` bucket, and a row pointing at an object that does not exist
-- renders a broken image on the page whose entire job is to look trustworthy.
-- Worse, it does not look broken: ReviewImages HIDES a tile whose URL fails, so
-- the page would quietly show fewer photos than the review has, with nothing
-- anywhere saying so. Upload, check one URL opens in a browser, then run this.
--
-- WHERE THE FILES CAME FROM. scripts/wix-review-photos.js downloaded them from
-- the old site; they were re-encoded to WebP (longest edge 1200, q82) through
-- the same sharp pipeline /api/reviews/upload uses. That re-encode is not
-- cosmetic: these are strangers' phone photographs, and one of them
-- (Thad's, lemon-mit-100) carried a GPS tag — the coordinates of wherever it
-- was taken. sharp drops metadata by default, so the WebPs carry none.
--
-- 🔴 FILENAMES HAVE NO HYPHENS, DELIBERATELY. The first batch was uploaded as
-- `berry-cherry-15-riv-1.webp` and arrived in Storage as `berrycherry15riv1.webp`
-- — something between the chat client and the bucket stripped them — so every
-- URL 404'd while the bucket looked correct and public. That cost a whole repair
-- migration (2026_08_review_image_url_repair.sql). A name with no hyphens cannot
-- lose any, and still satisfies isOwnReviewImage()'s ^[a-z0-9][a-z0-9-]*\.webp$.
-- The names here are already the stripped forms of the ones that batch used, so
-- rows repaired by that migration match these exactly.
--
-- 🔴 IT ONLY FILLS EMPTY ROWS, and that is what makes it safe to run against a
-- database whose real state cannot be read from the sandbox. Some of these were
-- attached by hand in the SQL editor in August — the repair migration exists
-- because four of them were live and 404ing — but the statements in the August
-- migration files are all commented out, so the folder cannot say which. A row
-- that already carries a photo is left exactly as it is; a row that does not
-- gets its photo. Both states end up correct, and running it twice does nothing.
--
-- HOW A PHOTO IS MATCHED TO A REVIEW. On (product_id, name), from the reviewer
-- names the capture recorded against each file. Three needed judgement and are
-- called out here rather than buried:
--
--   * Vena wrote two reviews — berry-cherry-15 (a tablet) and powder-7oh-81.
--     The photograph is two jars of orange powder, so it belongs to the powder
--     review. Read from the picture, not inferred from the order of the rows.
--   * Funky Frugal Mom appears three times under three spellings, on three
--     different products. The capture recorded the spelling per file, and each
--     spelling matches exactly one review, so the capitalisation IS the mapping.
--     Do not "tidy" those names in the reviews table.
--   * Noah wrote three reviews. The August batch had already settled his photo
--     on lemon-mit-100 (`lemonmit100noah1.webp`), and that is kept.
--
-- A photo on the wrong review is a stranger's picture published under someone
-- else's words, so where a name matched more than one row and nothing in the
-- picture settled it, the photo would be left off rather than guessed. None had
-- to be.
--
-- ⚠️ Six of the nineteen are on products that are currently `active = false`
-- (powder-7oh-93 ×4, fullspectrum-lemonade-15, lime-30). Their reviews still
-- render on /reviews, and the photos are there ready if a product is switched
-- back on. Not a mistake — just don't go looking for them on a product page.
--
-- Safe to run twice.

begin;

create temporary table _riv (product_id text, name text, file text) on commit drop;

insert into _riv (product_id, name, file) values
  ('blue-razz-30',             'AJ',               'bluerazz30aj1.webp'),
  ('blue-razz-30',             'Absternak',        'bluerazz30absternak1.webp'),
  ('blue-razz-30',             'Absternak',        'bluerazz30absternak2.webp'),
  ('blue-razz-30',             'Funkyfrugalmom',   'bluerazz30funkyfrugalmom1.webp'),
  ('cherry-30',                'Trav',             'cherry30trav1.webp'),
  ('cherry-30',                'Trav',             'cherry30trav2.webp'),
  ('berry-cherry-15',          'YxngHackey',       'berrycherry15yxnghackey1.webp'),
  ('berry-cherry-15',          'YxngHackey',       'berrycherry15yxnghackey2.webp'),
  ('berry-cherry-15',          'Funky Frugal Mom', 'berrycherry15funkyfrugalmom1.webp'),
  ('berry-cherry-15',          'Riv',              'berrycherry15riv1.webp'),
  ('lemon-mit-100',            'Noah',             'lemonmit100noah1.webp'),
  ('lemon-mit-100',            'Thad',             'lemonmit100thad1.webp'),
  ('lime-30',                  'Brent',            'lime30brent1.webp'),
  ('powder-7oh-81',            'Vena',             'powder7oh81vena1.webp'),
  ('powder-7oh-93',            'Tdawg',            'powder7oh93tdawg1.webp'),
  ('powder-7oh-93',            'Jordan',           'powder7oh93jordan1.webp'),
  ('powder-7oh-93',            'Matt Murphy',      'powder7oh93mattmurphy1.webp'),
  ('powder-7oh-93',            'TeaTime',          'powder7oh93teatime1.webp'),
  ('fullspectrum-lemonade-15', 'FunkyFrugalMom',   'fullspectrumlemonade15funkyfrugalmom1.webp');

-- A name that matches no review attaches nothing and says nothing, which is the
-- silent failure this whole area keeps producing. Refuse instead.
do $$
declare missing text;
begin
  select string_agg(distinct r.product_id || ' / ' || r.name, ', ')
    into missing
  from _riv r
  where not exists (
    select 1 from public.reviews v
     where v.product_id = r.product_id and v.name = r.name
  );
  if missing is not null then
    raise exception 'no review matches: %  — the reviews import has not been run, or a name was edited', missing;
  end if;
end $$;

-- Two photos belong to one review (Absternak, Trav, YxngHackey), so the files
-- are aggregated per review and written as one array. Ordered by filename so a
-- re-run cannot reshuffle the tiles on the page.
update public.reviews v
   set images = agg.files
  from (
    select product_id, name, array_agg(
             'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/review-images/' || file
             order by file
           ) as files
      from _riv group by product_id, name
  ) agg
 where v.product_id = agg.product_id
   and v.name = agg.name
   -- Only rows with nothing attached. This is what makes the file safe against a
   -- database that already had some of these applied by hand.
   and coalesce(array_length(v.images, 1), 0) = 0;

do $$
declare with_photos int; total_files int;
begin
  -- count(distinct v.id), not count(*): _riv holds one row per FILE, and three
  -- reviewers sent two photos each, so a plain count over this join returns 19
  -- and the check reads as a failure on a correct database. Caught by replaying
  -- against a scratch Postgres — reading it twice did not.
  select count(distinct v.id) into with_photos
    from public.reviews v join _riv r
      on r.product_id = v.product_id and r.name = v.name
   where coalesce(array_length(v.images, 1), 0) > 0;
  select sum(coalesce(array_length(v.images, 1), 0)) into total_files
    from public.reviews v join (select distinct product_id, name from _riv) d
      on d.product_id = v.product_id and d.name = v.name;
  raise notice 'reviews with photos: % of 16, files attached: % of 19', with_photos, total_files;
  if with_photos <> 16 then
    raise exception 'expected 16 reviews to carry photos, found %', with_photos;
  end if;
end $$;

commit;
