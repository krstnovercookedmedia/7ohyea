import type { Metadata } from 'next';
import { getPublishedPostsResult } from '@/lib/blogPost';
import { absoluteUrl } from '@/lib/seo';
import BlogIndex from '@/components/BlogIndex';

// A SERVER component, so the article list is in the HTML a crawler receives.
//
// This page held the posts in state and fetched them from /api/blog in an
// effect, so the server sent a listing with no articles in it and no links to
// any of them. For the 39 imported posts this page is the main internal route to
// every one, and internal links are how a crawler finds and weighs them — an
// empty index costs more than the index itself.
//
// It also had NO metadata: there was no layout.tsx beside it, so /blog inherited
// the root title and shipped with no description and no canonical.
//
// force-dynamic because the list is rows the owner edits in /admin.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  // Bare title: the root layout appends ' — 7OHYEA' via its template.
  title: 'Blog',
  description:
    'Plain-spoken writing about kratom and 7OH: the science, responsible-use practices, lab and sourcing guidance, and the transparency the category usually skips.',
  alternates: { canonical: absoluteUrl('/blog') },
  openGraph: {
    title: 'Blog — 7OHYEA',
    description:
      'Plain-spoken writing about kratom and 7OH: the science, responsible-use practices, lab and sourcing guidance, and the transparency the category usually skips.',
    url: absoluteUrl('/blog'),
    type: 'website',
  },
};

export default async function BlogPage() {
  const { posts, ok } = await getPublishedPostsResult();
  return <BlogIndex posts={posts} loadFailed={!ok} />;
}
