import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { hasPerm } from '@/lib/admin-auth';
import { reportError } from '@/lib/report';
import { fetchAllRows } from '@/lib/pagedRows';
import { rehostHeroImage } from '@/lib/blogHero';
import { postsNeedingCover, type CoverPost, type CoverResult } from '@/lib/blogCoverFix';

/**
 * Copy every article cover that lives on somebody else's website onto ours.
 *
 * The ingest already does this for new articles, so this is the backlog: the
 * ones published before that shipped, which still point at the tool's own CDN
 * and therefore render a brand photo instead of their real picture.
 *
 * 🔴 **Its own route, NOT an action on `/api/admin/blog`.** POST there inserts
 * the request body straight into `blog_posts`, so a field distinguishing "make
 * a post" from "repair the covers" is one mis-shaped request away from being
 * the wrong operation — the reason `/api/admin/subscribers` uses PUT for its
 * import rather than a flag on POST.
 */

// Each copy is a fetch (up to 8s), a sharp re-encode and an upload, so a
// backlog of a dozen is well past the platform's 10s default.
export const maxDuration = 60;

/**
 * 🔴 **Stop before the platform kills the request, not after.** A run cut off
 * mid-copy would leave the panel with no answer at all while some articles had
 * in fact been repaired — so the loop spends a budget and reports `remaining`,
 * and the panel calls again. Same shape and same reason as the campaign
 * sender's `CAMPAIGN_BUDGET_MS`.
 *
 * ⚠️ It is re-entrant by construction: a post repaired on the first pass no
 * longer matches `postsNeedingCover`, so the second pass simply does not see
 * it. There is no cursor to get wrong.
 */
const BUDGET_MS = 45_000;

export async function POST(req: NextRequest) {
  // Before `createServiceClient`, per the `inquiries.test.ts` sweep: this route
  // runs with the service key and bypasses RLS entirely.
  if (!hasPerm(req.headers.get('x-admin-key'), 'blog')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sb = createServiceClient();

  // Paged, because a plain select is silently capped at 1000 rows — and a cap
  // here would report "every cover is fine" about articles it never looked at.
  const { rows, error } = await fetchAllRows<CoverPost>((from, to) =>
    sb.from('blog_posts').select('id, title, img', { count: 'exact' }).order('sort_order').range(from, to));

  // 🔴 A failed read is a 500, NEVER an empty "nothing needed fixing". That
  // answer is a clean bill of health nobody earned, and it is the one that
  // gets believed and acted on — the `dbFallback.ts` rule.
  if (error) {
    await reportError('blog.covers.read', new Error(error));
    return NextResponse.json({ error: 'Could not read the articles.' }, { status: 500 });
  }

  const needing = postsNeedingCover(rows);
  const started = Date.now();
  const results: CoverResult[] = [];
  let remaining = 0;

  for (const post of needing) {
    // Checked BEFORE each copy rather than after, so the budget bounds the
    // request instead of being noticed once it has already been exceeded.
    if (Date.now() - started > BUDGET_MS) { remaining = needing.length - results.length; break; }

    const title = (post.title || post.id) as string;
    const stored = await rehostHeroImage((post.img || '').trim(), `blog-${post.id}`);

    // 🔴 A failure LEAVES THE ROW ALONE. Blanking it would destroy the only
    // thing that makes the picture recoverable at all — the original address —
    // and would silently replace a fixable article with a permanent brand
    // photo. Every reason is already an individual `blog.hero.*` row.
    if (!stored) {
      results.push({ id: post.id, title, ok: false, reason: 'The image could not be fetched, or is not an image any more.' });
      continue;
    }

    // ⚠️ supabase-js RETURNS `{ error }`; it does not throw. Unchecked, a
    // copied image whose url never reached the row reads as a success and the
    // article keeps showing the brand photo — with the button insisting it
    // worked, which is worse than it plainly failing.
    const { error: saveError } = await sb.from('blog_posts').update({ img: stored }).eq('id', post.id);
    if (saveError) {
      await reportError('blog.covers.save', saveError, { detail: { id: post.id }, alert: false });
      results.push({ id: post.id, title, ok: false, reason: 'Copied, but saving the new address failed.' });
      continue;
    }

    results.push({ id: post.id, title, ok: true, url: stored });
  }

  return NextResponse.json({
    checked: rows.length,
    needed: needing.length,
    results,
    remaining,
    done: remaining === 0,
  });
}
