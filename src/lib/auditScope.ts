// Which `error_log` rows are records of something that WORKED.
//
// 🔴 `error_log` is the only durable log this store has, so a handful of callers
// write deliberate audit records to it — a typed-address campaign test being the
// first. Those are not failures, and the developer panel's own heading says
// "Failures the store recovered from silently", so a successful test send read
// as a fault in the one place someone goes to find out whether anything is
// wrong. That is worse than merely untidy: the panel's value is that a quiet
// screen means a quiet store, and rows that are always there spend it.
//
// The split is by SCOPE PREFIX rather than a column, because a column would have
// to be threaded through `record_error`, the RPC's grants and every caller, and
// the scope is already the thing both the panel and the alerting branch key on.
//
// ⚠️ Import-free on purpose. The developer panel is a client component and reads
// this, while `report.ts` pulls in `createServiceClient`. Same split, and same
// reason, as `shippingRates.ts` vs `shipping.ts`.

/** Scopes under this prefix are audit records, never failures. */
export const AUDIT_SCOPE_PREFIX = 'audit.';

/**
 * The campaign test-send audit scope.
 *
 * Named here rather than written as a literal at the call site so the route, the
 * panel and the tests cannot drift onto three spellings of it — a typo would
 * silently file an audit record as a failure, which is exactly the bug this
 * module exists to fix.
 */
export const AUDIT_CAMPAIGN_TEST = `${AUDIT_SCOPE_PREFIX}campaignTest`;

/** True when a scope names an audit record rather than a failure. */
export function isAuditScope(scope: string | null | undefined): boolean {
  return String(scope ?? '').startsWith(AUDIT_SCOPE_PREFIX);
}

/**
 * Partition rows into failures and audit records, preserving order in both.
 *
 * Returns two arrays rather than a filter helper so a caller cannot render one
 * half and forget the other — which would hide the audit trail entirely, and the
 * whole point of writing it down is that somebody can read it.
 */
export function splitAuditRows<T extends { scope: string }>(rows: T[]): { failures: T[]; audit: T[] } {
  const failures: T[] = [];
  const audit: T[] = [];
  for (const row of rows ?? []) (isAuditScope(row?.scope) ? audit : failures).push(row);
  return { failures, audit };
}
