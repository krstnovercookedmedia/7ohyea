import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { clientIp, checkRateLimit } from '@/lib/admin-auth';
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

const ALLOWED_SCOPES = new Set(['render', 'global']);

export async function POST(req: NextRequest) {
  const noContent = new NextResponse(null, { status: 204 });
  try {
    const sb = createServiceClient();

    const limit = await checkRateLimit(sb, `report-ip:${clientIp(req)}`, MAX_REPORTS, WINDOW_MS, LOCKOUT_MS);
    if (limit.blocked) return noContent;

    const body = await req.json().catch(() => ({}));
    const kind = ALLOWED_SCOPES.has(String(body?.kind)) ? String(body.kind) : 'render';
    const message = String(body?.message ?? '').trim().slice(0, 500) || 'unknown client error';

    await reportError(`client.${kind}`, message, {
      detail: {
        path:   String(body?.path ?? '').slice(0, 300),
        digest: String(body?.digest ?? '').slice(0, 100),
        agent:  (req.headers.get('user-agent') ?? '').slice(0, 200),
      },
    });
  } catch {
    // Never surface anything to a page that is already broken.
  }
  return noContent;
}
