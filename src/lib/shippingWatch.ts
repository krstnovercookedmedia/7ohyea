// Is the store charging the flat fallback more often than it should?
//
// 🔴 THIS EXISTS BECAUSE FOUR SEPARATE CAUSES OF A FLAT-$25 ORDER WERE EACH
// FOUND THE SAME WAY: a customer told Kyle, Kyle told Kristine, days later.
// Every one of them was individually correct code — a timeout that was shorter
// than a provider's own poll budget, a partial rate list read as complete, an
// exact-cent match refusing a $1.54 re-price, and a button that could be pressed
// while the quote was still in flight. None of them threw, and the first three
// were invisible until instrumentation was added *after* the report.
//
// So the four fixes close the four known causes and nothing closes the fifth.
// What this closes instead is the DELAY: a rate that climbs is noticed in a day
// by the store rather than in a week by a customer.
//
// 🔑 IT IS A RATE, NEVER A COUNT, AND THAT IS THE WHOLE DESIGN.
// `FLAT_RATE_FALLBACK` is a legitimate outcome — an address no carrier will
// price still has to be able to check out, which is the standing rule that
// every one of those four fixes was careful not to break. One flat order in a
// day is the system working. Eight out of twenty is a defect. Only the
// proportion can tell those apart, so only the proportion is judged.
//
// ⚠️ Import-free, same rule as `shippingRates.ts` / `fx.ts` / `postal.ts`.
// Nothing here may reach for Supabase: the route does the counting and hands in
// two integers, which is what makes the judgement testable without a database —
// and this project has none in the sandbox.

/**
 * The share of orders above which a flat-rate run is treated as a fault.
 *
 * ⚠️ A JUDGEMENT CALL, NOT A MEASUREMENT — say so rather than defending it.
 * Nobody has measured the healthy baseline: the three instrumented causes were
 * only fixed on 2026-09-17/20/22 and the fourth on 09-24, so every figure in
 * `error_log` before then is a mixture of real unquotable addresses and bugs.
 * 25% is set well above what "a few PO boxes and a Canada Post outage" can
 * plausibly produce and well below the "at least one daily" Kyle was reporting.
 *
 * 🔑 The first firing is what calibrates it, which is why the alert carries the
 * counts: if it fires on a day whose flat orders are all genuine PO boxes, the
 * answer is to raise this number, not to delete the check.
 */
export const MAX_FLAT_SHARE = 0.25;

/**
 * 🔴 The absolute floor, and it is what stops a quiet day crying wolf.
 *
 * A share is meaningless on a small sample: two orders that are both PO boxes
 * is 100%, and alerting on that trains whoever reads it to ignore the next one
 * — the failure mode this file's own notes record for a permanently-red
 * pipeline and for a log whose loudest row is not a failure.
 */
export const MIN_FLAT_TO_ALERT = 4;

/** Hours of orders each run judges. Matches the daily schedule. */
export const WATCH_WINDOW_HOURS = 24;

export interface FlatRateCounts {
  /** Every order placed in the window, whatever it paid for shipping. */
  orders: number;
  /** Those charged exactly `FLAT_RATE_FALLBACK`. */
  flat: number;
}

export interface FlatRateVerdict {
  alert: boolean;
  /** 0–1. Zero when there are no orders, never NaN. */
  share: number;
  /**
   * Why it did or did not fire. `quiet` and `within-range` are both healthy and
   * are kept apart on purpose: "no orders at all" is a fact about the shop
   * having had a slow day, and reporting it as "the shipping rate is fine"
   * would be a clean bill of health nobody earned.
   */
  reason: 'quiet' | 'too-few-flat' | 'within-range' | 'spike';
}

/**
 * Judge one window's counts.
 *
 * 🔴 BOTH conditions must hold, and each guards a different false alarm:
 * the count floor covers a small sample, and the share covers growth. With the
 * count alone, a store doing 200 orders a day would alert on five genuine PO
 * boxes; with the share alone, a two-order Sunday alerts on one.
 */
export function judgeFlatRate({ orders, flat }: FlatRateCounts): FlatRateVerdict {
  // Guarded before the division rather than after: `0 / 0` is NaN, and every
  // comparison against NaN is false, so a bug here would present as the check
  // silently never firing — which is indistinguishable from the shop being
  // healthy, and is the exact shape of failure this whole file exists to end.
  if (orders <= 0) return { alert: false, share: 0, reason: 'quiet' };

  const share = flat / orders;
  if (flat < MIN_FLAT_TO_ALERT) return { alert: false, share, reason: 'too-few-flat' };
  if (share < MAX_FLAT_SHARE) return { alert: false, share, reason: 'within-range' };
  return { alert: true, share, reason: 'spike' };
}

/** `0.3636…` → `36%`, for the alert message. */
export function sharePct(share: number): number {
  return Math.round(share * 100);
}
