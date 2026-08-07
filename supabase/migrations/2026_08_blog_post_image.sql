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
