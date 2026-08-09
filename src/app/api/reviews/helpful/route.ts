import { NextRequest, NextResponse } from 'next/server';
import { parseBody, reviewHelpfulSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase';

const COOKIE = '7oh_helpful_votes';

// Increment a review's "was this helpful" count. Read-modify-write is fine at
// this scale. If the helpful_count column isn't migrated yet, this returns a
// graceful error and the UI simply leaves the count as-is.
//
// Dedup is a cookie of already-voted review ids — not bulletproof against
// someone clearing cookies, but it stops the trivial case of one script
// looping this endpoint to inflate a count with no friction at all.
export async function POST(req: NextRequest) {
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

    const cur = await supabase.from('reviews').select('helpful_count').eq('id', id).single();
    if (cur.error) return NextResponse.json({ error: cur.error.message }, { status: 400 });

    const next = (cur.data?.helpful_count ?? 0) + 1;
    const upd = await supabase.from('reviews').update({ helpful_count: next }).eq('id', id);
    if (upd.error) return NextResponse.json({ error: upd.error.message }, { status: 400 });

    voted.add(id);
    const res = NextResponse.json({ helpful_count: next });
    res.cookies.set(COOKIE, [...voted].slice(-200).join(','), {
      httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365,
    });
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
