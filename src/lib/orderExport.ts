// Choosing which orders land in a CSV export.
//
// The export previously took whatever the table was showing. That's the right
// default — the filters are how you pick a batch to work on — but it forces you
// to rearrange the screen before you can export something else, and it makes
// "everything, for the accountant" oddly hard to ask for.
//
// Pure and dependency-free so every scope is testable without a database or a
// browser, the way csv.ts is. The component only renders what this decides.

export interface ExportableOrder {
  created_at: string;
  payment_status: string;
  fulfillment_status: string;
}

export type ExportScopeId =
  | 'screen' | 'all' | 'pending' | 'paid' | 'unfulfilled' | 'fulfilled' | 'cancelled';

export interface ExportScope {
  id: ExportScopeId;
  label: string;
  hint: string;
  /** Absent for 'screen', which is supplied by the caller already filtered. */
  match?: (o: ExportableOrder) => boolean;
}

export const EXPORT_SCOPES: ExportScope[] = [
  { id: 'screen',      label: "What's on screen", hint: 'Respects the current search, filter and sort' },
  { id: 'all',         label: 'All orders',       hint: 'Everything, ignoring the filters above', match: () => true },
  { id: 'pending',     label: 'Pending payment',  hint: 'Ordered but not paid yet',  match: o => o.payment_status === 'pending' },
  { id: 'paid',        label: 'Paid',             hint: 'Payment received',          match: o => o.payment_status === 'paid' },
  { id: 'unfulfilled', label: 'Needs fulfillment',hint: 'Paid but not yet shipped',
    match: o => o.payment_status === 'paid' && o.fulfillment_status === 'unfulfilled' },
  { id: 'fulfilled',   label: 'Shipped',          hint: 'Already sent out',          match: o => o.fulfillment_status === 'fulfilled' },
  { id: 'cancelled',   label: 'Cancelled',        hint: 'Cancelled orders',          match: o => o.fulfillment_status === 'cancelled' },
];

/**
 * The order's calendar day in the VIEWER's timezone, as YYYY-MM-DD.
 *
 * created_at is UTC, but the date pickers and the table both speak local time.
 * Comparing UTC against a locally-picked date moves orders placed in the evening
 * into the next day — a 7pm PT order on the 4th is the 5th in UTC — which would
 * silently drop or add rows at both ends of an accounting period.
 */
export function localDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Is this order's local day inside an inclusive [from, to] range?
 *
 * Shared by the Orders table filter and the export chooser so the two can never
 * disagree about what "1-31 August" means. If they did, "export what's on
 * screen" would quietly stop being true.
 *
 * An empty bound means unbounded. An unparseable date is excluded whenever a
 * range is active, since it cannot be shown to fall inside one.
 */
export function inDateRange(createdAt: string, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  const day = localDay(createdAt);
  if (!day) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export interface ExportSelection {
  scope: ExportScopeId;
  /** YYYY-MM-DD, inclusive. Empty means unbounded. */
  from?: string;
  to?: string;
}

/**
 * Pick the rows to export.
 *
 * `onScreen` is the already-filtered, already-sorted list the table is showing;
 * `all` is everything loaded. Both are passed in so 'screen' can be exactly what
 * the user sees — re-deriving it here would let the two drift apart, which is
 * the bug the single `sorted` array was introduced to prevent.
 *
 * The date range applies to every scope, including 'screen', so "what I'm
 * looking at, but only last month" works without touching the filters.
 */
export function selectOrdersForExport<T extends ExportableOrder>(
  onScreen: T[], all: T[], sel: ExportSelection,
): T[] {
  const scope = EXPORT_SCOPES.find(s => s.id === sel.scope);
  const base = !scope || scope.id === 'screen'
    ? onScreen
    : all.filter(o => scope.match!(o));

  return base.filter(o => inDateRange(o.created_at, sel.from, sel.to));
}

/** `7ohyea-orders-paid-2026-08-01_2026-08-31-2026-08-06.csv` */
export function exportFilename(sel: ExportSelection, stamp: string, screenLabel = 'view'): string {
  const scopePart = sel.scope === 'screen' ? screenLabel : sel.scope;
  const range = sel.from || sel.to ? `-${sel.from || 'start'}_${sel.to || 'end'}` : '';
  return `7ohyea-orders-${scopePart}${range}-${stamp}.csv`;
}
