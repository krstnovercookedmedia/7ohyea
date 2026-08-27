/**
 * "The table is empty" and "the query failed" are different answers, and the
 * catalogue and the blog both used to give the same one to both.
 *
 * Six articles and seventeen products ship in the codebase as a fallback, so a
 * fresh project renders a real site before anything is written in /admin. The
 * fallback fired on `!data?.length` — which is also what an admin sees after
 * deleting every row. So deletion did nothing: each reader of the table
 * independently resurrected the built-in copies, and the site went on serving
 * things that no longer existed anywhere the owner could edit them.
 *
 * The distinction that matters is whether the database *answered*:
 *
 * - **It answered** — use what it said, including an empty list. The admin
 *   panel is the source of truth and an empty section is a legitimate state.
 * - **It failed** — an outage, a missing table, a bad key. We don't know what
 *   the table holds, so the shipped copies are better than a blank page. This
 *   is the case that protects checkout: an incident at Supabase must not empty
 *   the shop out from under a customer mid-order.
 *
 * Same reasoning as `parseFaqs` in chatDefaults.ts, where a stored empty array
 * is honoured and only a missing key falls back.
 *
 * Note this covers the *listings*. Pages that use the catalogue as a lookup
 * table for rows that already exist — a past order's line items, a review's
 * product name — deliberately keep the static array as a backfill, because a
 * retired product still has to render its own name in last month's order.
 */
export function rowsOrFallback<T>(
  data: T[] | null | undefined,
  error: unknown,
  fallback: T[],
): T[] {
  // `!data` covers the client returning null alongside a null error, which
  // shouldn't happen but would otherwise read as "deliberately empty".
  if (error || !data) return fallback;
  return data;
}
