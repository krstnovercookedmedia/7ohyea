import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

// Increment a review's "was this helpful" count. Read-modify-write is fine at
// this scale. If the helpful_count column isn't migrated yet, this returns a
// graceful error and the UI simply leaves the count as-is.
export async function POST(req: NextRequest) {
  try {
    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

    const supabase = createServiceClient();

    const cur = await supabase.from('reviews').select('helpful_count').eq('id', id).single();
    if (cur.error) return NextResponse.json({ error: cur.error.message }, { status: 400 });

    const next = (cur.data?.helpful_count ?? 0) + 1;
    const upd = await supabase.from('reviews').update({ helpful_count: next }).eq('id', id);
    if (upd.error) return NextResponse.json({ error: upd.error.message }, { status: 400 });

    return NextResponse.json({ helpful_count: next });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
