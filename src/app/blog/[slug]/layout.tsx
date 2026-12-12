import type { Metadata } from 'next';
import { absoluteUrl, absoluteImageUrl, OG_IMAGE } from '@/lib/seo';
import { getPost } from '@/lib/blogPost';
import { blogImage } from '@/lib/blogImages';
import { isNoindexBlogSlug } from '@/lib/blogNoindex';
import { blogSeoTitle, blogSeoDescription } from '@/lib/blogSeoTitle';

// Every article is a database row, so the metadata has to be read from one.
//
// This was a hardcoded map of the six posts that shipped in the codebase. Those
// six were deleted in /admin and 39 were imported from the old Wix blog, so the
// map named nothing that existed and missed everything that did: all 39 articles
// fell through to `{ title: 'Blog' }` with no description and no canonical. Every
// one of them would have appeared in Google as "Blog — 7OHYEA", which throws away
// most of what the /post/ redirects were built to preserve.
//
// force-dynamic because the titles come from a table the owner edits. Statically
// generated, an article renamed in /admin would keep its old title in search
// until the next deploy.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  // `params` is a Promise in Next 15+. Read synchronously it is undefined, so
  // the lookup missed on EVERY article — the bug this file already had once.
  const { slug } = await params;
  const post = await getPost(slug);

  // Bare titles. The root layout applies `template: '%s — 7OHYEA'`, so anything
  // carrying the brand itself renders it twice — "… — 7OHYEA Blog — 7OHYEA".
  if (!post) return { title: 'Blog' };

  const url = absoluteUrl(`/blog/${slug}`);
  return {
    title: blogSeoTitle(slug, post.title),
    description: blogSeoDescription(post.excerpt),
    // Missing entirely before. Without it the /post/ redirect hands Google a
    // page that never says which URL it wants credited.
    alternates: { canonical: url },
    // Live but unlisted (owner-approved 2026-11-28 brief). The canonical stays:
    // the page still says which URL it is, it just asks not to be listed.
    // `follow: true` keeps its internal links counting. The same list drops it
    // from sitemap.ts — see blogNoindex.ts.
    ...(isNoindexBlogSlug(slug) ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      // og:title is NOT templated, so it carries the brand on purpose.
      title: `${post.title} — 7OHYEA`,
      description: post.excerpt,
      url,
      type: 'article',
      // Deliberately no publishedTime. `created_at` is when the row was
      // imported, not when the article was written, and stamping 39 articles
      // with the same import date would be a claim we know to be false.
      // `date_label` holds the real month as display text ("Aug 2026"), which is
      // not precise enough for a timestamp.
      modifiedTime: post.updatedAt,
      // 🔴 The article's OWN cover, not the brand card. Next replaces the root
      // layout's openGraph rather than merging it, so before this every one of
      // the 39 imported posts shared as a bare text link — on articles that
      // exist entirely to be found and passed around, which is the worst place
      // on the site to lose the picture.
      // `blogImage()` resolves chosen → id-keyed map → default, and
      // `absoluteImageUrl()` is what stops a Supabase Storage URL being
      // prefixed with the site origin and broken. It returns undefined for
      // anything that is not a plain site-relative path or an https URL, so the
      // brand card is the floor rather than an empty tag.
      images: [absoluteImageUrl(blogImage(post.id, post.img)) ?? OG_IMAGE],
    },
  };
}

export default function BlogPostLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
