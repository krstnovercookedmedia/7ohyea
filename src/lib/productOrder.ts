/**
 * The order products appear in on /shop, as pure functions.
 *
 * `getProducts()` already orders by `sort_order` ascending, and the admin list
 * already defaults to the same sort — so this column has always BEEN the shop
 * order. What was missing was any way for the owner to set it: there is no
 * `sort_order` input anywhere in the product editor, and `EMPTY_PRODUCT` starts
 * it at 0, so every product ever added through /admin landed on the same value.
 * A table where every row ties comes back from Postgres in whatever order it
 * likes, which is why "how can I move products up and down" had no answer.
 *
 * Kept out of the panel because the arithmetic is the part that can be wrong
 * quietly — an off-by-one here reorders the shop, and the admin page has no
 * browser test setup to catch it.
 */

export interface Orderable { id: string; sort_order: number }

/**
 * The catalogue in its stored order.
 *
 * ⚠️ Ties break on `id`, and that is the load-bearing part. Every product
 * currently sits on `sort_order: 0` — the state this feature exists to fix —
 * and `.order('sort_order')` over a column where every row is equal lets
 * Postgres return them in ANY order, differing between one fetch and the next.
 * `Array.prototype.sort` being stable does not help: it faithfully preserves
 * whatever arbitrary order arrived.
 *
 * So without a deterministic second key the list reshuffles on reload, and an
 * arrow moves a different product than the one under the cursor. Sorting on the
 * id makes the tie resolve the same way every time, from any input order. It
 * stops mattering after the first reorder, which gives every row a distinct
 * value — but that first reorder is exactly when it matters most.
 */
export function inStoredOrder<T extends Orderable>(all: T[]): T[] {
  return [...all].sort((a, b) => (a.sort_order - b.sort_order) || a.id.localeCompare(b.id));
}

/**
 * Every product id, in the order they should be stored after moving `id` one
 * place up (`-1`) or down (`+1`). Returns null when the move cannot happen —
 * the row is already at the end of the list on screen, or is not on it.
 *
 * 🔴 It swaps with the neighbour THE OWNER CAN SEE, not the globally adjacent
 * row. With a filter applied — "15 mg" only, which is exactly the case that
 * prompted this — those are different products, and swapping against a hidden
 * one looks precisely like the button doing nothing. That is the complaint this
 * feature answers, so reintroducing it here would be self-defeating.
 *
 * 🔴 The renumbering is still computed across ALL products, because
 * `sort_order` is global to the shop. Numbering just the filtered rows 0..n
 * would drag every one of them to the front of /shop and silently reorder the
 * whole catalogue behind a filter the owner thought was only a view.
 */
export function reorderedIds(
  all: Orderable[], shownIds: string[], id: string, dir: -1 | 1,
): string[] | null {
  const shown = visibleInOrder(all, shownIds);
  const si = shown.indexOf(id);
  if (si < 0) return null;
  return reorderVisible(all, shownIds, id, si + dir);
}

/** The visible rows, in the order the list renders them. */
function visibleInOrder(all: Orderable[], shownIds: string[]): string[] {
  const visible = new Set(shownIds);
  return inStoredOrder(all).filter(p => visible.has(p.id)).map(p => p.id);
}

/**
 * Move `id` to position `toIndex` **of the visible list** — what a drag lands on,
 * and what an arrow asks for one step at a time.
 *
 * 🔴 It reorders the visible rows among THE SLOTS THEY ALREADY OCCUPY, rather
 * than rewriting the whole catalogue. With a filter applied the visible products
 * are scattered through the global order with hidden ones between them, and this
 * is what keeps those hidden ones exactly where they were: only the positions
 * that held a visible row are rewritten, in the new visible sequence.
 *
 * Numbering just the filtered rows 0..n instead would drag every one of them to
 * the front of /shop — silently reordering the whole catalogue behind a filter
 * the owner took for a view of it.
 *
 * Returns null when nothing would move: out of bounds, unknown id, or already
 * there. The caller uses that both to refuse the action and to grey out an arrow,
 * so a disabled state can never drift from the move it guards.
 */
export function reorderVisible(
  all: Orderable[], shownIds: string[], id: string, toIndex: number,
): string[] | null {
  const ordered = inStoredOrder(all).map(p => p.id);
  const visible = new Set(shownIds);
  // The global positions holding a visible row. These are the only slots this
  // function is allowed to write, and they are written in order.
  const slots: number[] = [];
  ordered.forEach((pid, i) => { if (visible.has(pid)) slots.push(i); });

  const shown = slots.map(i => ordered[i]);
  const from = shown.indexOf(id);
  if (from < 0) return null;
  if (toIndex < 0 || toIndex >= shown.length || toIndex === from) return null;

  const moved = [...shown];
  moved.splice(from, 1);
  moved.splice(toIndex, 0, id);

  const next = [...ordered];
  slots.forEach((slot, i) => { next[slot] = moved[i]; });
  return next;
}

/**
 * Whether a row can move in a given direction, for enabling the arrows.
 *
 * Shares `reorderedIds` rather than restating the bounds test: a disabled-state
 * rule that drifts from the move it guards either greys out a legal move or
 * offers one that silently does nothing.
 */
export function canMove(all: Orderable[], shownIds: string[], id: string, dir: -1 | 1): boolean {
  return reorderedIds(all, shownIds, id, dir) !== null;
}
