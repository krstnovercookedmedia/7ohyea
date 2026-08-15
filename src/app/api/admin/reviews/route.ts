import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { awardReviewPoints, reverseReviewPoints } from '@/lib/loyalty';
import { reportError } from '@/lib/report';

// Resolve an email to an account id (loyalty is account-holders-only), scanning
// the auth user list. Returns null for guests / unknown emails.
async function userIdForEmail(sb: ReturnType<typeof createServiceClient>, email?: string | null): Promise<string | null> {
  const target = (email || '').trim().toLowerCase();
  if (!target) return null;
  try {
    const { data } = await sb.auth.admin.listUsers({ perPage: 1000 });
    const match = (data?.users ?? []).find(u => (u.email || '').toLowerCase() === target);
    return match?.id ?? null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'reviews')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('reviews')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ reviews: data ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!requirePerm(req, 'reviews')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const { id, approved, featured, verified, owner_reply } = await req.json();
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

    const updates: Record<string, unknown> = {};
    if (approved !== undefined) updates.approved = approved;
    if (featured !== undefined) updates.featured = featured;
    if (verified !== undefined) updates.verified = verified;
    if (owner_reply !== undefined) {
      updates.owner_reply = owner_reply || null;
      updates.owner_reply_at = owner_reply ? new Date().toISOString() : null;
    }

    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('reviews')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // Reward the reviewer with loyalty points the first time their review is
    // approved — only if the review's email belongs to an account. Idempotent,
    // best-effort (never fails the approval).
    if (approved === true && data) {
      try {
        const r = data as { id: string; email?: string | null };
        const uid = await userIdForEmail(supabase, r.email);
        if (uid) await awardReviewPoints(supabase, uid, r.id);
      } catch (e) { void reportError('loyalty.review', e, { detail: { reviewId: id } }); }
    }

    // Taking a review down takes its reward back. Without this, approving paid
    // out permanently: a review pulled as spam still cost the store its points.
    if (approved === false && data) {
      try {
        await reverseReviewPoints(supabase, (data as { id: string }).id);
      } catch (e) { void reportError('loyalty.reviewClawback', e, { detail: { reviewId: id } }); }
    }

    return NextResponse.json({ review: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!requirePerm(req, 'reviews')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

    const supabase = createServiceClient();
    // Deleting a review takes its reward back too — otherwise the quickest way
    // to keep points for a review the store rejected is to have it deleted
    // rather than unapproved.
    //
    // Reversed BEFORE the delete so that a reversal failure leaves the review
    // still standing in admin: it can be retried, and the ledger still matches
    // what's published. Reversing after a successful delete would leave nothing
    // on screen to retry from, and no way to tell which review the points were
    // for.
    try { await reverseReviewPoints(supabase, id); }
    catch (e) { void reportError('loyalty.reviewClawback', e, { detail: { reviewId: id } }); }

    const { error } = await supabase.from('reviews').delete().eq('id', id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
