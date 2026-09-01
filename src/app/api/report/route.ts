import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { clientIp, checkRateLimit } from '@/lib/admin-auth';
import { clientReportSchema } from '@/lib/schemas';
import { reportError } from '@/lib/report';

// Receives client-side render errors from error.tsx / global-error.tsx.
//
// This endpoint is public and therefore untrusted: everything is length-capped
// and rate-limited per IP, and the scope is forced into the `client.*` namespace
// so a caller can't forge a report that looks like it came from a server path.
// It always answers 204 — a browser that just crashed gains nothing from an
// error response, and we don't want to leak whether the write succeeded.

export const dynamic = 'force-dynamic';

const MAX_REPORTS = 5;                    // per IP
const WINDOW_MS   = 10 * 60 * 1000;       // per 10 minutes
const LOCKOUT_MS  = 10 * 60 * 1000;

// `auth-reset` is not a render crash: it is the password-reset email failing to
// send. Supabase sends that mail, not us, so it never reaches reportError on the
// server — the browser holds the only evidence, and without a scope here it had
// nowhere to put it. See account/forgot-password.
const ALLOWED_SCOPES = new Set(['render', 'global', 'auth-reset']);

export async function POST(req: NextRequest) {
  const noContent = new NextResponse(null, { status: 204 });
  try {
    const sb = createServiceClient();

    const limit = await checkRateLimit(sb, `report-ip:${clientIp(req)}`, MAX_REPORTS, WINDOW_MS, LOCKOUT_MS);
    if (limit.blocked) return noContent;

    // safeParse, and a failure is still recorded rather than rejected. The
    // caller is a page that has already crashed, which makes it the most likely
    // source of a malformed body and the least useful thing to turn away — the
    // report is the signal. The schema caps every field; anything unparseable
    // falls back to empty and is logged as such.
    const parsed = clientReportSchema.safeParse(await req.json().catch(() => ({})));
    const body = parsed.success ? parsed.data : {};
    const kind = ALLOWED_SCOPES.has(String(body.kind)) ? String(body.kind) : 'render';
    const message = String(body.message ?? '').trim().slice(0, 500) || 'unknown client error';

    await reportError(`client.${kind}`, message, {
      detail: {
        path:   String(body.path ?? '').slice(0, 300),
        digest: String(body.digest ?? '').slice(0, 100),
        agent:  (req.headers.get('user-agent') ?? '').slice(0, 200),
        malformed: parsed.success ? undefined : true,
      },
    });
  } catch {
    // Never surface anything to a page that is already broken.
  }
  return noContent;
}
