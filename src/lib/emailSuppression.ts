import { createServiceClient } from './supabase';
import { reportError } from './report';
import { fetchAllRows } from './pagedRows';

/**
 * The email suppression list (`public.email_suppressions`,
 * `2026_11_email_suppressions.sql`).
 *
 * 🔴 WHY A LIST AND NOT JUST THE DELETE. `/api/unsubscribe` has always deleted
 * the subscriber row, which is enough until something ADDS the address back.
 * The admin bulk import re-pastes old customer documents as a matter of course,
 * and a deleted row leaves no trace that the person ever said no — so every
 * import silently re-subscribed everyone who had unsubscribed. The list is the
 * memory of the "no".
 *
 * WHO MAY CLEAR AN ENTRY: only somebody giving FRESH EXPRESS CONSENT themselves
 * — typing their address into the subscribe form, ticking the checkout box, or
 * pressing "Yes, add me" after an order (`clearSuppression`). An import is not
 * consent from that person, so it SKIPS suppressed addresses and says how many.
 *
 * 🔴 FAILS SAFE ON A MISSING TABLE. Every migration here is applied by hand, so
 * until this one is the table does not exist. That must not break unsubscribe,
 * signup, checkout or campaigns: a missing table reads as "nobody suppressed"
 * and is reported ONCE per process (`email.suppression.missing`, alert: false)
 * naming the migration. Any OTHER read failure is returned as an error so a
 * caller about to SEND can refuse rather than guess — mailing someone who
 * unsubscribed is the one outcome this file exists to prevent.
 */

export const SUPPRESSION_MIGRATION = '2026_11_email_suppressions.sql';

/** Above this many addresses, read the whole list once instead of `in()` chunks. */
const IN_CHUNK = 200;

type Sb = ReturnType<typeof createServiceClient>;

export function normEmail(e: string): string {
  return String(e || '').trim().toLowerCase();
}

/** 42P01 = undefined table (Postgres); PGRST205 = not in PostgREST's schema cache. */
export function isMissingTable(err: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  return code === '42P01' || code === 'PGRST205'
    || /email_suppressions.*(does not exist|schema cache)/i.test(String(err.message || ''));
}

let reportedMissing = false;
function noteMissing(): void {
  if (reportedMissing) return;
  reportedMissing = true;
  void reportError('email.suppression.missing',
    `email_suppressions table is missing — apply ${SUPPRESSION_MIGRATION}`, { alert: false });
}
/** Test hook: lets each test observe the report-once behaviour afresh. */
export function _resetSuppressionReport(): void { reportedMissing = false; }

export interface SuppressionRead {
  /** Lowercased addresses that are suppressed, among the ones asked about. */
  suppressed: Set<string>;
  /** Non-null only for a real read failure (NOT a missing table). */
  error: string | null;
}

/** Which of these addresses are on the suppression list. */
export async function suppressedAmong(emails: string[], sb: Sb = createServiceClient()): Promise<SuppressionRead> {
  const wanted = [...new Set(emails.map(normEmail).filter(Boolean))];
  const suppressed = new Set<string>();
  if (!wanted.length) return { suppressed, error: null };
  try {
    if (wanted.length > IN_CHUNK) {
      // PAGED: a plain select is silently capped at 1000 rows (pagedRows.ts).
      const all = await fetchAllRows<{ email: string }>(
        (from, to) => sb.from('email_suppressions').select('email', { count: 'exact' }).range(from, to),
      );
      if (all.error) {
        if (isMissingTable({ message: all.error })) { noteMissing(); return { suppressed, error: null }; }
        return { suppressed, error: all.error };
      }
      // A truncated read is NOT a whole one — treat it as a failure, since an
      // address past the cut would be mailed.
      if (all.truncated) return { suppressed, error: 'suppression list read was truncated' };
      const want = new Set(wanted);
      for (const r of all.rows) { const e = normEmail(r.email); if (want.has(e)) suppressed.add(e); }
      return { suppressed, error: null };
    }
    const { data, error } = await sb.from('email_suppressions').select('email').in('email', wanted);
    if (error) {
      if (isMissingTable(error)) { noteMissing(); return { suppressed, error: null }; }
      return { suppressed, error: error.message };
    }
    for (const r of (data || []) as { email: string }[]) suppressed.add(normEmail(r.email));
    return { suppressed, error: null };
  } catch (e) {
    return { suppressed, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Whether one address is suppressed. `error` set means "could not tell". */
export async function isSuppressed(email: string, sb?: Sb): Promise<{ suppressed: boolean; error: string | null }> {
  const r = await suppressedAmong([email], sb);
  return { suppressed: r.suppressed.has(normEmail(email)), error: r.error };
}

/** The addresses NOT suppressed, plus how many were dropped. */
export async function filterSuppressed(
  emails: string[], sb?: Sb,
): Promise<{ allowed: string[]; skipped: string[]; error: string | null }> {
  const r = await suppressedAmong(emails, sb);
  const allowed: string[] = [], skipped: string[] = [];
  for (const e of emails) (r.suppressed.has(normEmail(e)) ? skipped : allowed).push(e);
  return { allowed, skipped, error: r.error };
}

/**
 * Add an address to the list. Never throws; returns whether it stored.
 * `ignoreDuplicates` so a second unsubscribe keeps the ORIGINAL date and reason
 * — the first "no" is the one worth having on record.
 */
export async function suppress(email: string, reason: string, sb: Sb = createServiceClient()): Promise<boolean> {
  const e = normEmail(email);
  if (!e) return false;
  try {
    const { error } = await sb.from('email_suppressions')
      .upsert({ email: e, reason }, { onConflict: 'email', ignoreDuplicates: true });
    if (!error) return true;
    if (isMissingTable(error)) { noteMissing(); return false; }
    void reportError('email.suppression.write', error.message, { alert: false });
    return false;
  } catch (err) {
    void reportError('email.suppression.write', err, { alert: false });
    return false;
  }
}

/**
 * Remove an address from the list — ONLY on fresh express consent given by
 * that person (subscribe form, checkout box, post-order "Yes, add me").
 * Never throws. A missing table is a no-op: there is nothing to clear.
 */
export async function clearSuppression(email: string, sb: Sb = createServiceClient()): Promise<void> {
  const e = normEmail(email);
  if (!e) return;
  try {
    const { error } = await sb.from('email_suppressions').delete().eq('email', e);
    if (error && !isMissingTable(error)) {
      void reportError('email.suppression.clear', error.message, { alert: false });
    } else if (error) noteMissing();
  } catch (err) {
    void reportError('email.suppression.clear', err, { alert: false });
  }
}
