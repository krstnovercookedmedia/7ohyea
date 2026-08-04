import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';

// Read-only view of error_log for the admin Reports tab.
//
// Alerts already go out by email, but email is a poor triage surface: you can't
// see whether something is still happening, how often, or what else broke at the
// same time. This is the "is anything wrong right now" list.
//
// Gated on the existing 'reports' permission rather than a new section, so no
// permission plumbing changes and existing admin users keep working. error_log
// rows can carry internal context, so this must never be public.

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'reports')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sb = createServiceClient();
  const { data, error } = await sb
    .from('error_log')
    .select('fingerprint, scope, message, count, first_seen, last_seen, notified_at')
    .order('last_seen', { ascending: false })
    .limit(50);

  if (error) {
    // A missing table means the migration hasn't been applied — say so plainly
    // rather than rendering an empty list that looks like "nothing is wrong".
    return NextResponse.json({ error: error.message, errors: [] }, { status: 200 });
  }

  return NextResponse.json({ errors: data ?? [] });
}
