import { isRemovedBlogSlug } from '@/lib/blogRemoved';
import { isHiddenFromBlogList } from '@/lib/blogNoindex';
import { cache } from 'react';
import { createServiceClient } from './supabase';

/**
 * Server-side reads for blog articles.
 *
 * Exists so `/blog/[slug]` can be a SERVER component. Before this the article
 * page fetched `/api/blog/[slug]` from a `useEffect`, which meant the server
 * sent a skeleton and the words only appeared after JavaScript ran — for 39
 * imported articles whose entire value is search traffic. That is the same
 * failure the age gate caused storefront-wide (see the SEO section in
 * CLAUDE.md), reappearing on the pages least able to afford it.
 *
 * Wrapped in React's `cache()` because Next calls `generateMetadata` and the
 * page as separate passes on the same request. Without it every article hits the
 * database twice for identical rows.
 */

export interface BlogPost {
  id: string;
  title: string;
  cat: string;
  read: string;
  date: string;
  tone: string;
  excerpt: string;
  body: string;
  img?: string;
  featured?: boolean;
  updatedAt?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toPost(r: any): BlogPost {
  return {
    id: r.id, title: r.title, cat: r.cat,
    read: r.read_time, date: r.date_label, tone: r.tone,
    excerpt: r.excerpt ?? '', body: r.body ?? '',
    // Null means "not chosen"; blogImage() then falls back to the id-keyed map.
    img: r.img ?? undefined,
    featured: r.featured ?? false,
    updatedAt: r.updated_at ?? undefined,
  };
}

/**
 * One published article, or null when there is no such post.
 *
 * Returns null for a genuine miss AND for a database failure. The distinction
 * matters elsewhere (see dbFallback.ts) but not here: both mean this request
 * cannot render an article, and inventing one from a hardcoded copy is what left
 * deleted posts on the site.
 */
export const getPost = cache(async (slug: string): Promise<BlogPost | null> => {
  if (isRemovedBlogSlug(slug)) return null;
  try {
    const sb = createServiceClient();
    const { data } = await sb
      .from('blog_posts')
      .select('*')
      .eq('id', slug)
      .eq('published', true)
      .maybeSingle();
    return data ? toPost(data) : null;
  } catch {
    return null;
  }
});

/**
 * Every published article, in the admin's order, plus whether the read worked.
 *
 * The flag is not decoration: an empty blog and an unreachable database look
 * identical in the returned array, and the index has to say different things —
 * "no articles yet" is a state the owner chose, "couldn't load" is a fault the
 * reader can retry. Same distinction as dbFallback.ts, carried to the caller
 * because a server component cannot catch what it did not await.
 */
export const getPublishedPostsResult = cache(async (): Promise<{ posts: BlogPost[]; ok: boolean }> => {
  try {
    const sb = createServiceClient();
    const { data, error } = await sb
      .from('blog_posts')
      .select('id,title,cat,read_time,date_label,tone,excerpt,featured,img,updated_at')
      .eq('published', true)
      .order('sort_order');
    if (error || !data) return { posts: [], ok: false };
    return { posts: data.map(toPost).filter(p => !isRemovedBlogSlug(p.id)).filter(p => !isHiddenFromBlogList(p.id)), ok: true };
  } catch {
    return { posts: [], ok: false };
  }
});

/** Just the articles, for callers that have nothing different to say on failure. */
export const getPublishedPosts = cache(async (): Promise<BlogPost[]> =>
  (await getPublishedPostsResult()).posts);
