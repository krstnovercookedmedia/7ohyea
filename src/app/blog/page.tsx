import type { Metadata } from 'next';
import { getPublishedPostsResult } from '@/lib/blogPost';
import { absoluteUrl, OG_IMAGE } from '@/lib/seo';
import { clampPage, pageHref } from '@/lib/blogPaging';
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

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const DESCRIPTION =
  'Plain-spoken writing about kratom and 7OH: the science, lab handling and storage, testing and sourcing, and the transparency the category usually skips.';

/**
 * Per-page metadata, so each page of the listing describes itself.
 *
 * Every page **self-canonicalises** — page 2 points at page 2, not back at
 * /blog. Pointing them all at page 1 is the well-worn way to tell Google the
 * other pages are duplicates, which is how the articles listed only on pages
 * 2–4 stop being crawled from here at all. `pageHref` keeps page 1 on the bare
 * /blog so there is no /blog?page=1 competing with it.
 */
export async function generateMetadata({ searchParams }: Search): Promise<Metadata> {
  const { posts } = await getPublishedPostsResult();
  const page = clampPage((await searchParams).page, Math.max(0, posts.length - 1));
  const url = absoluteUrl(pageHref(page));
  // Bare title: the root layout appends ' — 7OHYEA' via its template.
  const title = page > 1 ? `Blog (page ${page})` : 'Blog';

  // Unique per page: the same description on all 12 listing pages was flagged as duplicate.
  const description = page > 1 ? `${DESCRIPTION} Page ${page}.` : DESCRIPTION;

  return {
    title,
    description,
    alternates: { canonical: url },
    // `images` is required here: Next replaces the root layout's openGraph
    // wholesale rather than merging it, so omitting it shares with no card.
    openGraph: { title: `${title} — 7OHYEA`, description, url, type: 'website', images: [OG_IMAGE] },
  };
}

export default async function BlogPage({ searchParams }: Search) {
  const { posts, ok } = await getPublishedPostsResult();
  // Minus the featured post: it is the hero above the grid, on every page, and
  // is not one of the ten cards. Counting it here would put an eleventh slot on
  // page 1 and leave the last page one short.
  const page = clampPage((await searchParams).page, Math.max(0, posts.length - 1));
  return <BlogIndex posts={posts} loadFailed={!ok} initialPage={page} />;
}
