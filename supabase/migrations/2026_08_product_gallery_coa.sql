-- Put the MGM-15 certificate of analysis on the Cherry product page.
--
-- WHY A MIGRATION AND NOT src/lib/products.ts. `gallery` exists on the Product
-- type and the product page already renders it (`galleryImages` in
-- src/app/product/[id]/page.tsx builds [img, ...gallery] with thumbnails), but
-- the catalogue in products.ts is only the FALLBACK — /api/products serves rows
-- from the database whenever it can reach it, and productsServer.ts reads
-- `r.gallery` off the row. Editing the static file would change nothing on the
-- live site. So the value has to go in the database.
--
-- The column is added here rather than assumed: `gallery` is read by
-- productsServer.ts but was never created by any migration in this folder, and
-- `select('*')` returns no error for a column that isn't there — it just comes
-- back undefined, which is exactly the failure that looks like "the images
-- didn't save". add column if not exists makes this safe whether or not the
-- live table already has it.
--
-- ⚠️ UPLOAD THE TWO FILES FIRST, to the `product-images` bucket (public, the same
-- one /api/admin/upload writes to). The URLs below assume:
--     coamgm15crx2p1.webp
--     coamgm15crx2p2.webp
-- No hyphens in those names on purpose — the review photos were uploaded with
-- hyphens and reached Storage without them, and every URL 404'd. `*.supabase.co`
-- with the /storage/v1/object/public/ path is already allowed in
-- next.config.ts images.remotePatterns, so next/image will serve them.
--
-- ⚠️ CHECK THE BATCH MATCHES. The COA is for sample "051826MR - CRX2", issued
-- 2026-06-08. The Cherry product carries batch 'MGM-2505-CH'. Publishing a
-- certificate against the wrong batch is worse than publishing none, and only
-- the owner can confirm they correspond.

alter table public.products add column if not exists gallery text[];

update public.products
   set gallery = array[
     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/coamgm15crx2p1.webp',
     'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/coamgm15crx2p2.webp'
   ]
 where id = 'cherry-30';

-- Check: one row, two urls.
--   select id, gallery from public.products where id = 'cherry-30';
--
-- And that both files are really in the bucket:
--   select u as url,
--          exists (select 1 from storage.objects o
--                  where o.bucket_id = 'product-images'
--                    and o.name = split_part(u, '/product-images/', 2)) as file_exists
--     from public.products p, unnest(p.gallery) as u
--    where p.id = 'cherry-30';
