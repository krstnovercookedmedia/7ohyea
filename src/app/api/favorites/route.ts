import { NextRequest, NextResponse } from 'next/server';
import { parseBody, favoritesSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase';
import { resolveUserId } from '@/lib/loyalty';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { sanitizeIds, mergeIds, MAX_SAVED } from '@/lib/favoritesSync';
import { reportError } from '@/lib/report';

// The account-backed half of saved products. The device keeps its own copy in
// localStorage — that's what makes saving work for a guest, and what makes the
// heart fill instantly — and this is what makes the list survive a new phone.
//
// POST = read (optionally merging the device's list in on first sync)
// PUT  = replace the account's list with exactly what was sent
//
// Everything is keyed off the caller's access token resolved server-side. There
// is no user id in the request body on purpose: one that could be sent would let
// anyone read or overwrite another customer's saved list.
export const dynamic = 'force-dynamic';

/** `{ ids }` for a user, newest save first. */
async function readIds(sb: ReturnType<typeof createServiceClient>, userId: string): Promise<string[]> {
  const { data, error } = await sb
    .from('saved_products')
    .select('product_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(MAX_SAVED);
  if (error) {
    void reportError('favorites.read', error.message, { detail: { userId } });
    throw new Error(error.message);
  }
  return (data ?? []).map(r => String(r.product_id));
}

/**
 * Make the account's list exactly `ids`.
 *
 * Rows that survive are left alone rather than deleted and re-inserted, so
 * `created_at` — which is the sort order — keeps meaning "when this was saved"
 * instead of "when it was last synced". Re-inserting would shuffle a customer's
 * list on every device that signed in.
 */
async function writeIds(
  sb: ReturnType<typeof createServiceClient>, userId: string, ids: string[], existing: string[],
): Promise<void> {
  // The diff is computed here rather than expressed as a `not in (…)` filter:
  // that form needs the id list hand-quoted into a PostgREST filter string, and
  // getting the quoting wrong deletes either nothing or everything.
  const gone = existing.filter(id => !ids.includes(id));
  const added = ids.filter(id => !existing.includes(id));

  if (gone.length) {
    const del = await sb.from('saved_products').delete().eq('user_id', userId).in('product_id', gone);
    if (del.error) {
      void reportError('favorites.write', del.error.message, { detail: { userId, op: 'delete' } });
      throw new Error(del.error.message);
    }
  }

  if (added.length) {
    const ins = await sb.from('saved_products').upsert(
      added.map(product_id => ({ user_id: userId, product_id })),
      { onConflict: 'user_id,product_id', ignoreDuplicates: true },
    );
    if (ins.error) {
      void reportError('favorites.write', ins.error.message, { detail: { userId, op: 'insert' } });
      throw new Error(ins.error.message);
    }
  }
}

// Read the account's saved list. If `ids` is sent, they are the device's list and
// get merged in first — this is the one-time adoption of whatever was saved
// before signing in. See mergeIds for why it must happen exactly once.
export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.favorites);
  if (limited) return limited;

  try {
    const parsed = await parseBody(req, favoritesSchema);
    if (!parsed.ok) return parsed.response;

    const sb = createServiceClient();
    const userId = await resolveUserId(sb, parsed.data.token);
    // Not 401: a guest is a normal caller here, they simply have no account list.
    // Returning an error would make the sync component treat an expired session
    // as a failure and retry, rather than as "nothing to sync".
    if (!userId) return NextResponse.json({ signedIn: false, ids: [] });

    const account = await readIds(sb, userId);
    const device = sanitizeIds(parsed.data.ids);
    if (!parsed.data.ids) return NextResponse.json({ signedIn: true, ids: account });

    const merged = mergeIds(device, account);
    if (merged.length !== account.length) await writeIds(sb, userId, merged, account);
    return NextResponse.json({ signedIn: true, ids: merged });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// Replace the account's list. Sent by the device whenever its list changes, so
// the last action wins — which is the right resolution for a favourites list,
// where two devices disagreeing means one of them is simply out of date.
export async function PUT(req: NextRequest) {
  const limited = await enforce(req, LIMITS.favorites);
  if (limited) return limited;

  try {
    const parsed = await parseBody(req, favoritesSchema);
    if (!parsed.ok) return parsed.response;

    const sb = createServiceClient();
    const userId = await resolveUserId(sb, parsed.data.token);
    if (!userId) return NextResponse.json({ signedIn: false, ids: [] });

    const ids = sanitizeIds(parsed.data.ids ?? []);
    await writeIds(sb, userId, ids, await readIds(sb, userId));
    return NextResponse.json({ signedIn: true, ids });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
