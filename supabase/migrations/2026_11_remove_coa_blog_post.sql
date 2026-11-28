-- Owner, 2026-11-28: remove the COA guide article from the blog entirely.
-- The site already hides it and redirects its URL to /blog (blogRemoved.ts);
-- this removes the row itself so it no longer appears in /admin → Blog either.
-- Safe to re-run. The original text is still in 2026_08_blog_import_wix_2.sql.
delete from public.blog_posts where id in ('how-to-read-coa', 'read-coa');
