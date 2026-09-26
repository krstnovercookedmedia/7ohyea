/**
 * Read EVERY row of a table, past PostgREST's row cap.
 *
 * 🔴 **Supabase caps a select at 1000 rows and says nothing about it.** There
 * is no error, no flag on the response and no truncation notice — a query that
 * matched 1,200 rows returns 1,000 of them and looks exactly like a query that
 * matched 1,000. Every failure this causes is therefore silent by
 * construction, and the two it has already caused here were both silent for
 * weeks:
 *
 *   · the Subscribers tab reported `rows.length` as the list total, so a
 *     1,200-address list read as **1000** — the number the owner spotted;
 *   · the campaign sender read the list with **no limit at all**, so a send
 *     reached 1,000 people, recorded 1,000 recipients, and reported a 100%
 *     success rate. The ~200 who were never emailed appear nowhere: not in the
 *     campaign row, not in `campaign_recipients`, not in `error_log`. Nothing
 *     distinguishes it from a complete send.
 *
 * `loyaltyAdmin`'s liability total already had to solve this once with an
 * explicit `.range(0, 20000)` and a `truncated` flag. This is that lesson made
 * reusable, because the next table to cross 1,000 rows will do the same thing.
 *
 * 🔑 **It pages against the DATABASE'S OWN COUNT, not against a page-size
 * guess.** The obvious implementation stops when a page comes back shorter
 * than it asked for — and that is wrong precisely where it matters: ask for
 * 5,000, the server caps you at 1,000, and 1,000 < 5,000 reads as "that was
 * the last page". You would stop at the cap while believing you had
 * everything, which is the original bug wearing a loop. Asking for the exact
 * count alongside the first page costs nothing extra and needs no assumption
 * about what the server's limit is, or whether it changes.
 *
 * ⚠️ Import-free, same rule as `shippingRates.ts` / `fx.ts`.
 */

/** One page. Matches what Supabase's cap is, so a page is never short by surprise. */
export const PAGE_SIZE = 1000;

/**
 * A hard ceiling, so a runaway count cannot spend a request's whole budget.
 * Well above any list this store will have; crossing it sets `truncated`.
 */
export const MAX_ROWS = 100_000;

export interface PageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
  count?: number | null;
}

export interface AllRows<T> {
  rows: T[];
  /** The database's own count of matching rows — NOT `rows.length`. */
  total: number;
  /**
   * True when `rows` is knowingly incomplete: a page failed, or `MAX_ROWS` was
   * hit. 🔴 Callers must not present a truncated read as a whole one — that is
   * the entire fault this module exists to end.
   */
  truncated: boolean;
  error: string | null;
}

/**
 * @param page Fetches rows `from`..`to` inclusive. It MUST request the exact
 *   count, i.e. `.select('...', { count: 'exact' }).range(from, to)` — without
 *   it there is nothing to page against and the read stops at the first page.
 */
export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  opts: { pageSize?: number; max?: number } = {},
): Promise<AllRows<T>> {
  const pageSize = Math.max(1, opts.pageSize ?? PAGE_SIZE);
  const max = Math.max(1, opts.max ?? MAX_ROWS);

  const first = await page(0, pageSize - 1);
  if (first.error) {
    return { rows: [], total: 0, truncated: true, error: first.error.message };
  }
  const rows = first.data || [];
  // `??` rather than `||` because the question is "did the caller ask for a
  // count?", not "is it truthy".
  // ⚠️ Honest note: the two are INDISTINGUISHABLE here and a mutation between
  // them survives. They differ only when the count is 0 while rows exist,
  // which no database can produce. Kept as the correct operator for the
  // meaning, NOT claimed as a guard — see `pagedRows.test.ts`.
  const total = first.count ?? rows.length;

  while (rows.length < total && rows.length < max) {
    const to = Math.min(rows.length + pageSize, max) - 1;
    const next = await page(rows.length, to);
    if (next.error) {
      return { rows, total, truncated: true, error: next.error.message };
    }
    const batch = next.data || [];
    // 🔴 The infinite-loop guard. A server that answers an in-range request
    // with nothing would otherwise be asked for the same page for ever, inside
    // a request with a time budget. Stopping and reporting `truncated` is the
    // honest outcome: we know the count and we know we do not have that many.
    if (!batch.length) break;
    rows.push(...batch);
  }

  return { rows, total, truncated: rows.length < total, error: null };
}
