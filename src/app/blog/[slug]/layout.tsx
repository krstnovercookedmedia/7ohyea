import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/seo';
import { getPost } from '@/lib/blogPost';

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
    title: post.title,
    description: post.excerpt,
    // Missing entirely before. Without it the /post/ redirect hands Google a
    // page that never says which URL it wants credited.
    alternates: { canonical: url },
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
    },
  };
}

export default function BlogPostLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
