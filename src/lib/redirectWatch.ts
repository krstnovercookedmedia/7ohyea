// 🔴 A REDIRECT POINTING AT A PRODUCT THE CATALOGUE NO LONGER SERVES.
//
// `EXACT_REDIRECTS` sends ~15 ranking Wix URLs straight at `/product/<id>`.
// `active` lives in the database, so switching a product off in /admin turns
// one of those into a 308 into "This product isn't available" — which this
// project's own notes call worse than no redirect at all, because it spends the
// ranking on nothing.
//
// 🔑 IT HAS NOW HAPPENED THREE TIMES IN A MONTH, in both directions:
//   2026-09-12  three products switched back ON and left in RETIRED_PRODUCT_IDS
//   2026-10-11  `ice-berry-30` switched OFF and left out of it
//   2026-10-12  `mojito-15` and `fruit-punch-50` found the same way
// Every one was found by a person loading a URL. `redirects.test.ts` cannot see
// it and is not broken for failing to: it reads a hand-maintained list against
// itself, and the fact that decides the answer is a database column.
//
// 🔴 SO THIS READS THE LIVE CATALOGUE, NOT THE LIST. Same shape as
// `/api/cron/shipping-watch` reading the orders table rather than `error_log`:
// a check that consults the same hand-written list the bug lives in can only
// ever confirm the list agrees with itself. The catalogue is the outcome.

import { ALL_REDIRECTS, RETIRED_PRODUCT_IDS, type Redirect } from './redirects';

const PRODUCT_PREFIX = '/product/';

/**
 * The product id a redirect destination names, or null if it does not name one.
 *
 * ⚠️ A destination carrying `:` is a PATTERN placeholder, not an id. No pattern
 * points at `/product/` today, so this guard is insurance rather than
 * load-bearing — but a future `/product-page/:slug` → `/product/:slug` rule
 * would otherwise be reported for ever as a dead product called `:slug`, which
 * is the kind of permanent false alarm that gets a whole check ignored.
 */
export function productIdFromDestination(destination: string): string | null {
  if (!destination.startsWith(PRODUCT_PREFIX)) return null;
  const id = destination.slice(PRODUCT_PREFIX.length);
  // A single dynamic segment: `/product/[id]`. Anything with a further slash, a
  // query or a fragment is a different route and not ours to judge.
  if (!id || /[/?#:]/.test(id)) return null;
  return id;
}

export interface RedirectDrift {
  /** A ranking URL 308ing into a page that renders "isn't available". */
  dead: { source: string; id: string }[];
  /**
   * Listed as retired while the catalogue is serving it. Not a broken page —
   * the quieter half: its Wix URL goes to `/shop` while the product it earned
   * its ranking for is on sale one click away.
   */
  retiredButLive: string[];
  /** How many `/product/<id>` destinations were examined, for the response. */
  checked: number;
}

/**
 * Compare the redirect map against the catalogue that is actually being served.
 *
 * 🔴 THE CALLER MUST REFUSE AN EMPTY `liveIds`, AND THIS THROWS IF IT DOES NOT.
 * An empty catalogue means the database could not be read — the `dbFallback.ts`
 * rule — and judged against one, EVERY product redirect looks dead at once. The
 * resulting mail would name fifteen URLs, none of them broken, on the one
 * morning the store is already having a bad day. That is how a check teaches
 * people to ignore it. Same refusal, and the same reasoning, as `setCatalog`
 * declining to prune a cart against an empty list.
 */
export function findRedirectDrift(
  liveIds: Iterable<string>,
  redirects: readonly Redirect[] = ALL_REDIRECTS,
  retired: readonly string[] = RETIRED_PRODUCT_IDS,
): RedirectDrift {
  const live = new Set(liveIds);
  if (live.size === 0) {
    throw new Error('refusing to judge redirects against an empty catalogue');
  }

  const dead: { source: string; id: string }[] = [];
  let checked = 0;

  for (const r of redirects) {
    const id = productIdFromDestination(r.destination);
    if (!id) continue;
    checked++;
    if (!live.has(id)) dead.push({ source: r.source, id });
  }

  return {
    dead,
    retiredButLive: retired.filter(id => live.has(id)),
    checked,
  };
}

/** True when either direction has drifted. Kept here so the route and the
 *  tests agree on what "a problem" means rather than each spelling it out. */
export function hasDrift(d: RedirectDrift): boolean {
  return d.dead.length > 0 || d.retiredButLive.length > 0;
}
