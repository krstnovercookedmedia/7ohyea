import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';

// Read-only view of error_log for the admin Reports tab.
//
// Alerts already go out by email, but email is a poor triage surface: you can't
// see whether something is still happening, how often, or what else broke at the
// same time. This is the "is anything wrong right now" list.
//
// 🔴 Gated on its OWN 'errors' permission, which is a developer section (see
// DEV_SECTIONS in admin-auth). It used to ride on 'reports' — "no permission
// plumbing changes and existing admin users keep working" — but that quietly
// handed the full error log to any staff member granted Reports, which is a
// sales screen. These rows carry response bodies, internal scopes and customer
// context, so who can read them is a real decision rather than a convenience.

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'errors')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sb = createServiceClient();
  // `detail` included deliberately. Every fail-open path in this codebase puts
  // the context that makes a failure diagnosable in there — the third party's
  // own response body, the field that was empty, the order it happened on — and
  // leaving it out made the panel a list of symptoms with the causes
  // unreachable. A ClickShip booking refused with `bad or missing data` is the
  // whole message; the body naming the field is in `detail`, and reading it
  // meant opening the SQL editor.
  const { data, error } = await sb
    .from('error_log')
    .select('fingerprint, scope, message, count, first_seen, last_seen, notified_at, detail')
    .order('last_seen', { ascending: false })
    .limit(50);

  if (error) {
    // A missing table means the migration hasn't been applied — say so plainly
    // rather than rendering an empty list that looks like "nothing is wrong".
    return NextResponse.json({ error: error.message, errors: [] }, { status: 200 });
  }

  return NextResponse.json({ errors: data ?? [] });
}
