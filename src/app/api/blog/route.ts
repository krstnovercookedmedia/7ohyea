import { NextResponse } from 'next/server';
import { isRemovedBlogSlug } from '@/lib/blogRemoved';
import { isHiddenFromBlogList } from '@/lib/blogNoindex';
import { createServiceClient } from '@/lib/supabase';
import { rowsOrFallback } from '@/lib/dbFallback';

// force-dynamic: Supabase's own client isn't tracked by Next's fetch cache,
// so `revalidate` alone doesn't reliably invalidate this — same issue found
// and confirmed live on /api/products.
export const dynamic = 'force-dynamic';

const STATIC_POSTS = [
  { id: 'what-is-7oh', title: 'What is 7-hydroxymitragynine, really?', cat: 'Science', read: '6 min', date: 'May 2026', tone: 't1', excerpt: 'The alkaloid behind the name 7OHYEA: what it is, how it differs from raw leaf, and why potency demands more care, not less.', featured: true },
  { id: 'start-low', title: "Start low, go slow: a beginner's first week", cat: 'Responsible use', read: '5 min', date: 'May 2026', tone: 't4', excerpt: 'A practical, no-hype walkthrough of finding your floor before your ceiling.' },
  { id: 'kratom-sleep', title: '7OH, rest, and recovery: what people report', cat: 'Wellness', read: '5 min', date: 'Apr 2026', tone: 't5', excerpt: 'Why some reach for a low evening dose, and the honest limits of what we can claim.' },
  { id: 'tolerance', title: 'Tolerance and rest days, explained', cat: 'Responsible use', read: '4 min', date: 'Mar 2026', tone: 't6', excerpt: 'How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest.' },
  { id: 'storage', title: 'Storing botanicals so they actually last', cat: 'Practical', read: '3 min', date: 'Mar 2026', tone: 't2', excerpt: "Light, heat, and humidity are the enemies of alkaloid content. Here's the simple fix." },
];

function dbToPost(r: Record<string, unknown>) {
  return {
    id:       r.id as string,
    title:    r.title as string,
    cat:      r.cat as string,
    read:     r.read_time as string,
    date:     r.date_label as string,
    tone:     r.tone as string,
    excerpt:  r.excerpt as string,
    featured: r.featured as boolean,
    // May be null/absent. blogImage() treats that as "not chosen" and falls
    // back to the id-keyed map, so the six built-in posts keep their pictures
    // whether or not the column has been backfilled.
    img:      (r.img as string | null) ?? undefined,
  };
}

export async function GET() {
  try {
    const sb = createServiceClient();
    const { data, error } = await sb
      .from('blog_posts')
      .select('id,title,cat,read_time,date_label,tone,excerpt,featured,img')
      .eq('published', true)
      .order('sort_order');
    // An empty table is an answer, not a failure. This used to fall back on
    // `!data?.length`, so deleting every post in /admin left the built-in six
    // on the site with no way to remove them — see dbFallback.ts.
    const rows = rowsOrFallback(data?.map(dbToPost).filter(p => !isRemovedBlogSlug(p.id)), error, STATIC_POSTS);
    // The French articles stay live at their own URLs but are off the list
    // (blogNoindex.ts). Applied AFTER the fallback so a fallback result keeps its
    // identity for the `source` check below.
    const posts = rows === STATIC_POSTS ? rows : rows.filter(p => !isHiddenFromBlogList(p.id));
    // Identity, not a length check: rowsOrFallback returns the fallback array
    // itself, and an empty result from the database is 'db', not 'static'.
    return NextResponse.json({ posts, source: posts === STATIC_POSTS ? 'static' : 'db' });
  } catch {
    return NextResponse.json({ posts: STATIC_POSTS, source: 'static' });
  }
}
