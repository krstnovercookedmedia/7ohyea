// 🔴 Blog articles REMOVED from the site (owner, 2026-11-28: "The blog should be
// completely removed regarding COAs"). The COA is shown in every product's
// image carousel, so the guide to reading one pointed people away from it.
//
// Removed in THREE layers, because each covers a gap the others leave:
//  - the row is deleted by 2026_11_remove_coa_blog_post.sql — applied by hand,
//    so until it runs the database still holds it;
//  - every read path (getPost, the list, /api/blog, the sitemap) drops these
//    ids, so the article is gone from the deploy onward whether or not the
//    migration has run, and a re-run of the Wix import cannot bring it back;
//  - RETIRED_ROUTES in redirects.ts 308s the old URLs to /blog, so a ranking or
//    bookmarked link lands on the blog index rather than a 404.
//
// `read-coa` is the built-in fallback copy of the same article.
// Import-free: read by server routes and by the client blog index.
export const REMOVED_BLOG_SLUGS: readonly string[] = ['how-to-read-coa', 'read-coa'];

export function isRemovedBlogSlug(slug: string): boolean {
  return REMOVED_BLOG_SLUGS.includes(slug);
}
