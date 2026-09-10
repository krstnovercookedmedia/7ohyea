/**
 * A row of product cards that may hold FEWER items than it has columns.
 *
 * Client, 2026-09-10, from a photo of an ultrawide monitor: *"top picks is
 * having issues in wide screen"*. `.grid-4col` is `repeat(4, 1fr)` and the
 * owner has exactly two products ticked as Top Picks, so the two cards sat at a
 * quarter of the row each with **598px of nothing** beside them — measured, not
 * eyeballed. That reads as a broken layout rather than as a short list, which
 * is the same complaint the hardcoded `FEATURED_IDS` produced when it went
 * stale at three products in a four-column grid.
 *
 * 🔴 **Four rails have this shape, not one**, which is why this is a shared
 * helper rather than a fix on the home page: Top Picks, the city pages' "Shop
 * our 7OH tablets", "Recently viewed" (a browsing history — almost always one
 * or two) and "Pairs well with" (`.slice(0, 3)` off a category filter, so
 * regularly fewer than three). Recently viewed is the one that has been wrong
 * on nearly every page view.
 *
 * This file holds only the count. Every dimension lives in `.product-rail` in
 * `globals.css`, because the row has to change at a breakpoint and an inline
 * style outranks a media query — the trap `.buy-row`, `.nl-copy`,
 * `.ship-countdown` and the pack tiles each shipped with. What is passed inline
 * is a **count**, which is data the stylesheet cannot know.
 */
import type { CSSProperties } from 'react';

/** Columns each rail lays out on at its widest. Must match `globals.css`. */
export const RAIL_COLUMNS = { four: 4, three: 3 } as const;

/**
 * The inline custom property `.product-rail` reads.
 *
 * Clamped to the column count: a fifth card would otherwise ask for a fifth
 * track and make the row wider than its container. Clamped up to 1 as well —
 * `repeat(0, …)` is invalid and would drop the grid's template entirely,
 * which fails as a full-width single column rather than as nothing.
 *
 * Returned as a style object rather than a bare number so no call site invents
 * its own property name; a typo there is silent, because `var(--rail-n, 4)`
 * falls back to the full row and looks exactly like the bug being fixed.
 */
export function railVars(count: number, columns: number = RAIL_COLUMNS.four): CSSProperties {
  const n = Math.max(1, Math.min(Math.floor(count) || 1, columns));
  return { '--rail-n': String(n) } as CSSProperties;
}
