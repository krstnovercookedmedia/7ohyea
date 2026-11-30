import { createServiceClient } from './supabase';
import { isAuditScope } from './auditScope';
import { alertRecipients } from './adminAddresses';

// NOTE: './email' is imported lazily, inside the alert branch only. A static
// import would create a cycle — email.ts reports its own send failures through
// here — and the alert path is rare enough that the deferred load costs nothing.

// Error monitoring for the paths that deliberately swallow failures.
//
// Several flows here fail open on purpose — transactional email, loyalty awards,
// the referral clawback, the loyalty config read — so that a third-party outage
// can't break checkout. That's the right default, but it means the only trace is
// a console.error in an ephemeral Vercel log. reportError() gives those paths a
// durable record plus an alert, without ever becoming a failure source itself.
//
// Contract: this NEVER throws and never rejects. It is the last line of defence;
// if it fell over it would take the caller's error down with it.

const NOTIFY_AFTER = '1 hour';   // at most one alert per fingerprint per hour
const MAX_DETAIL   = 4000;

export interface ReportOptions {
  /** Extra context stored with the occurrence. Keep it free of secrets. */
  detail?: Record<string, unknown>;
  /** Email the admin on first occurrence in the window. Default true. */
  alert?: boolean;
}

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message || err.name;
  if (typeof err === 'string') return err;
  try { return JSON.stringify(err) ?? 'unknown error'; } catch { return 'unknown error'; }
}

// Group occurrences that are the same failure. Digits are collapsed so ids,
// order numbers and timestamps in a message don't each become their own
// fingerprint (and their own alert).
function fingerprintOf(scope: string, message: string): string {
  const normalized = message.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  return `${scope}:${normalized}`.slice(0, 200);
}

// The durable write is a network call, so it is bounded: a reporter that hangs
// would hold every `await reportError(...)` caller with it.
const RECORD_TIMEOUT_MS = 5000;

/**
 * Whether the durable record can be attempted at all. Pure, so it is testable
 * without touching the network.
 *
 * 🔴 Without real credentials `createServiceClient()` falls back to
 * `placeholder.supabase.co`, and the write becomes a doomed request to a host
 * that does not exist. Under Vitest that request outlives the test that caused
 * it: ~140 call sites are fire-and-forget (`void reportError(...)`), so the
 * failure's console line lands after the worker has started closing and CI
 * fails with `EnvironmentTeardownError: Closing rpc while "onUserConsoleLog"
 * was pending` — with every test green. Worse, a test that has stubbed
 * `fetch` hands ITS fake response to supabase-js, which then throws
 * `Cannot read properties of undefined (reading 'get')` on the missing headers
 * and can pollute that test's own fetch-call assertions. Unit tests never get
 * the network write, even if the shell happens to export real credentials.
 */
export function canRecordRemotely(env: Record<string, string | undefined> = process.env): boolean {
  if (env.VITEST || env.NODE_ENV === 'test') return false;
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

// Reports still in flight. `void reportError(...)` is deliberate at the call
// sites (a report must never delay checkout), so this is the one place that can
// say whether background reporting has finished.
const inflight = new Set<Promise<void>>();

/** Resolve once every report started so far has settled. Never rejects. */
export async function flushReports(): Promise<void> {
  while (inflight.size) await Promise.allSettled([...inflight]);
}

/**
 * Record a swallowed failure and alert if it's new (or newly recurring).
 * Always safe to await; always resolves.
 */
export function reportError(scope: string, err: unknown, opts: ReportOptions = {}): Promise<void> {
  const p = record(scope, err, opts);
  inflight.add(p);
  void p.finally(() => inflight.delete(p));
  return p;
}

async function record(scope: string, err: unknown, opts: ReportOptions): Promise<void> {
  const message = messageOf(err);

  // Always keep the console line — it's what shows up in `vercel logs` while
  // you're actively debugging, and it survives even if the DB write fails.
  // Synchronous on purpose: it is emitted inside the caller's own tick.
  console.error(`[${scope}] ${message}`, opts.detail ?? '');

  // No credentials (local dev, CI, unit tests): the console line is the record.
  if (!canRecordRemotely()) return;

  try {
    const sb = createServiceClient();
    // A mocked or half-initialised client must not turn into a TypeError here.
    if (typeof sb?.rpc !== 'function') return;

    let detail: string | null = null;
    try {
      const payload = { ...opts.detail, stack: err instanceof Error ? err.stack : undefined };
      detail = JSON.stringify(payload).slice(0, MAX_DETAIL);
    } catch { /* unserializable context is not worth failing over */ }

    const { data, error } = await sb.rpc('record_error', {
      p_fingerprint:  fingerprintOf(scope, message),
      p_scope:        scope,
      p_message:      message,
      p_detail:       detail,
      p_notify_after: NOTIFY_AFTER,
    }).abortSignal(AbortSignal.timeout(RECORD_TIMEOUT_MS));
    if (error) throw new Error(error.message);

    const row = Array.isArray(data) ? data[0] : data;
    // 🔴 An `audit.*` scope can NEVER alert, whatever the caller passed. Every
    // audit write today sets `alert: false`, and this makes that a property of
    // the reporter rather than a convention each call site has to remember — the
    // failure mode being an email headed "audit.campaignTest failing" about
    // something that worked, sent to the owner, at whatever hour it happened.
    if (isAuditScope(scope)) return;
    if (!row?.should_notify || opts.alert === false) return;

    // 🔴 Routed by SCOPE, not to one fixed list — see `alertRecipients()`. Two
    // different kinds of mail arrive here: a failing scope, which is usually the
    // developer's, and a returned or failed parcel, which is the shop's and
    // needs a refund or a re-ship. `ERROR_ALERT_EMAIL` moves the first kind off
    // the store's customer-facing inbox without taking the parcel alert with it.
    // Whichever list it resolves to, it is EVERY address on it and not the
    // first: a notification reaching one of two configured admins is one the
    // other silently never sees.
    //
    // ⚠️ Reads the env rather than `adminEmails()`, and must keep doing so —
    // that helper reports its own absence, and reporting from inside the
    // reporter is the loop this file's lazy import exists to avoid.
    const to = alertRecipients(scope);
    if (!to.length) return;

    const { sendEmail, emailWrapper, escapeHtml } = await import('./email');

    const occurrences = Number(row.occurrences) || 1;
    // Note the deliberate asymmetry: this send is NOT itself reported. Reporting
    // a failed alert email would either loop or bury the original error.
    await sendEmail(
      to,
      `[7OHYEA] ${scope} failing`,
      emailWrapper(`
        <h2 style="margin:0 0 12px;font-size:19px;color:#111">${escapeHtml(scope)}</h2>
        <p style="margin:0 0 14px;color:#374151;line-height:1.6">
          <strong>${escapeHtml(message)}</strong>
        </p>
        <p style="margin:0 0 14px;color:#6b7280;font-size:13px">
          Occurrence ${occurrences} for this fingerprint. Further alerts for the
          same failure are suppressed for ${NOTIFY_AFTER}.
        </p>
        ${detail ? `<pre style="margin:0;padding:12px;background:#f4f2f3;border-radius:6px;font-size:11.5px;white-space:pre-wrap;word-break:break-word;color:#374151">${escapeHtml(detail.slice(0, 1500))}</pre>` : ''}
      `),
      undefined, { kind: 'admin_error' });
  } catch (e) {
    // Swallowed on purpose — see the contract above.
    console.error(`[report] could not record error for ${scope}:`, e);
  }
}
