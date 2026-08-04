// Shared authorization for Vercel Cron routes.
//
// Vercel sends `Authorization: Bearer $CRON_SECRET` on scheduled invocations.
// The `?key=` form is kept so a route can be triggered by hand during setup
// without crafting a header.
//
// The four older cron routes each inline their own copy of this and pass
// requireSecret: false semantics (missing secret → allowed). They're left alone
// deliberately — changing how a live scheduled job authenticates is not
// something to do as a drive-by. This exists so new routes have one place to
// get it right, and so the fail-closed path is directly testable.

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
