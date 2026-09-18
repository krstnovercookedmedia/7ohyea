import { createServiceClient } from './supabase';
import { isAuditScope } from './auditScope';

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

/**
 * Record a swallowed failure and alert if it's new (or newly recurring).
 * Always safe to await; always resolves.
 */
export async function reportError(scope: string, err: unknown, opts: ReportOptions = {}): Promise<void> {
  const message = messageOf(err);

  // Always keep the console line — it's what shows up in `vercel logs` while
  // you're actively debugging, and it survives even if the DB write fails.
  console.error(`[${scope}] ${message}`, opts.detail ?? '');

  try {
    const sb = createServiceClient();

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
    });
    if (error) throw new Error(error.message);

    const row = Array.isArray(data) ? data[0] : data;
    // 🔴 An `audit.*` scope can NEVER alert, whatever the caller passed. Every
    // audit write today sets `alert: false`, and this makes that a property of
    // the reporter rather than a convention each call site has to remember — the
    // failure mode being an email headed "audit.campaignTest failing" about
    // something that worked, sent to the owner, at whatever hour it happened.
    if (isAuditScope(scope)) return;
    if (!row?.should_notify || opts.alert === false) return;

    const { sendEmail, emailWrapper, escapeHtml, splitAddresses } = await import('./email');
    // Every configured admin, not the first one. Error alerts and the carrier
    // "returned / delivery problem" alert both arrive here, and those are
    // exactly the two the owner and the agency both asked to see — a returned
    // parcel needs a refund or a re-ship from the store, while a failing scope
    // usually needs the developer. Sending to one of them means the other
    // silently never hears about it.
    // Read from the env directly rather than through adminEmails(): that helper
    // reports its own absence, and reporting from inside the reporter is the
    // loop this file's lazy import exists to avoid.
    const to = splitAddresses(process.env.ADMIN_EMAIL);
    if (!to.length) return;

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
