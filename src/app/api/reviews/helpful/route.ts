import { NextRequest, NextResponse } from 'next/server';
import { parseBody, reviewHelpfulSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { reportError } from '@/lib/report';

const COOKIE = '7oh_helpful_votes';

// Increment a review's "was this helpful" count. Read-modify-write is fine at
// this scale. If the helpful_count column isn't migrated yet, this returns a
// graceful error and the UI simply leaves the count as-is.
//
// Dedup is a cookie of already-voted review ids — not bulletproof against
// someone clearing cookies, but it stops the trivial case of one script
// looping this endpoint to inflate a count with no friction at all.
//
// 🔴 **The cookie was the ONLY friction, and a cookie is not a rate limit.**
// It is set by this same response, so anything that does not keep cookies —
// curl, a loop, any script at all — was never slowed down for a moment. Every
// other public write here goes through `enforce`; this one did not, and it is
// a write, running the service key, on a number shown to shoppers as social
// proof. The two work together: the cookie stops an honest double-tap, the
// limit stops the loop.
export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.helpful);
  if (limited) return limited;

  try {
    const parsed = await parseBody(req, reviewHelpfulSchema);
    if (!parsed.ok) return parsed.response;
    const { id } = parsed.data;
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

    const voted = new Set((req.cookies.get(COOKIE)?.value || '').split(',').filter(Boolean));
    if (voted.has(id)) {
      return NextResponse.json({ error: 'Already marked this one as helpful.' }, { status: 429 });
    }

    const supabase = createServiceClient();

    // 🔴 **The database's own message is NEVER returned to a public caller.**
    // It used to be, verbatim: PostgREST names the table, the column and the
    // constraint that refused, which tells somebody probing this endpoint
    // exactly what the schema looks like and how to shape the next attempt.
    // The detail is not lost — `reportError` puts it in `error_log`, where
    // `/admin/dev` → Errors is the place to read it.
    const cur = await supabase.from('reviews').select('helpful_count').eq('id', id).single();
    if (cur.error) {
      await reportError('reviews.helpful.read', cur.error, { detail: { id }, alert: false });
      return NextResponse.json({ error: "Couldn't record that just now." }, { status: 400 });
    }

    const next = (cur.data?.helpful_count ?? 0) + 1;
    const upd = await supabase.from('reviews').update({ helpful_count: next }).eq('id', id);
    if (upd.error) {
      await reportError('reviews.helpful.write', upd.error, { detail: { id }, alert: false });
      return NextResponse.json({ error: "Couldn't record that just now." }, { status: 400 });
    }

    voted.add(id);
    const res = NextResponse.json({ helpful_count: next });
    res.cookies.set(COOKIE, [...voted].slice(-200).join(','), {
      httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365,
    });
    return res;
  } catch (err) {
    // Same rule for a thrown error: an exception message can carry anything,
    // including a connection string. Report it, answer generically.
    await reportError('reviews.helpful', err, { alert: false });
    return NextResponse.json({ error: "Couldn't record that just now." }, { status: 500 });
  }
}
