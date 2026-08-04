// Shared authorization for Vercel Cron routes.
//
// Vercel sends `Authorization: Bearer $CRON_SECRET` on scheduled invocations.
// The `?key=` form is kept so a route can be triggered by hand during setup
// without crafting a header.
//
// Every cron route now fails CLOSED: a missing CRON_SECRET denies rather than
// allowing. Each route used to inline its own copy of this check with
// `if (!secret) return true`, which meant that with the variable unset — as it
// was in Production until it was noticed — anyone with the URL could trigger
// customer-facing email (abandoned-cart, loyalty-expire) and balance expiry.
//
// requireSecret is kept as an option rather than hardcoded so the dev-convenience
// behaviour is still expressible, but it must now be opted into explicitly at the
// call site instead of being what you get by forgetting.

export interface CronAuthOptions {
  /**
   * What to do when CRON_SECRET is unset.
   *
   * `true`  → deny. Correct for anything destructive: an endpoint that issues
   *           DELETEs shouldn't be world-callable just because a var is missing.
   * `false` → allow, matching the older routes, which only send email or read.
   */
  requireSecret?: boolean;
}

/** Whether this request is a legitimate cron invocation. */
export function cronAuthorized(
  req: { headers: { get(name: string): string | null }; url: string },
  { requireSecret = true }: CronAuthOptions = {},
): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return !requireSecret;

  const auth = req.headers.get('authorization');
  if (auth === `Bearer ${secret}`) return true;

  // Compare the query param too, but only after the header check, so the common
  // path doesn't depend on URL parsing succeeding.
  try {
    return new URL(req.url).searchParams.get('key') === secret;
  } catch {
    return false;
  }
}

/**
 * The 401 body every cron route returns when unauthorized.
 *
 * A missing secret is reported so it can't fail closed *silently*: a scheduled
 * job that never runs looks exactly like one with nothing to do, and the whole
 * point of failing closed is that you find out. `./report` is imported lazily to
 * keep this module free of the Supabase client at import time, so the
 * authorization logic above stays testable on its own.
 */
export async function reportMissingCronSecret(scope: string): Promise<void> {
  if (process.env.CRON_SECRET) return;
  const { reportError } = await import('./report');
  await reportError(`${scope}.config`, new Error('CRON_SECRET is not set; this cron cannot run'));
}
