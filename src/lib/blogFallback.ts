/**
 * "The table is empty" and "the query failed" are different answers, and the
 * blog used to give the same one to both.
 *
 * Six articles ship in the codebase as a fallback so a fresh project renders a
 * real blog before anything is written in /admin. The fallback fired on
 * `!data?.length` — which is also what an admin sees after deleting every post.
 * So deleting them did nothing: `/api/blog`, `/api/blog/[slug]` and the sitemap
 * each independently resurrected the built-in six, and the site went on serving
 * articles that no longer existed anywhere the owner could edit them.
 *
 * The distinction that matters is whether the database *answered*:
 *
 * - **It answered** — use what it said, including an empty list. The admin
 *   panel is the source of truth and an empty blog is a legitimate state.
 * - **It failed** — an outage, a missing table, a bad key. We don't know what
 *   the blog holds, so the shipped copies are better than a blank page.
 *
 * Same reasoning as `parseFaqs` in chatDefaults.ts, where a stored empty array
 * is honoured and only a missing key falls back.
 */
export function postsOrFallback<T>(
  data: T[] | null | undefined,
  error: unknown,
  fallback: T[],
): T[] {
  // `!data` covers the client returning null alongside a null error, which
  // shouldn't happen but would otherwise render as "deliberately empty".
  if (error || !data) return fallback;
  return data;
}
