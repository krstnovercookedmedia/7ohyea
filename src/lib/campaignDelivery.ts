/**
 * Who actually received a campaign, and who did not.
 *
 * Owner, 2026-09-26: *"Not sure how to see who received and who didn't"*.
 *
 * 🔴 **The data already existed and there was no screen for it.**
 * `campaign_recipients` has carried one row per address since 2026-08 —
 * `status`, `attempts`, `error`, `sent_at` — precisely so that a partial send
 * is recoverable. Nothing in `/admin` ever read it, so the only thing the
 * owner could see was two counters on the campaign row, and those answer "how
 * many" rather than "which ones". A list of people who did not get an email is
 * only useful if you can get the addresses out.
 *
 * ⚠️ Import-free, same rule as `orderLine.ts` / `pagedRows.ts` — the admin
 * panel is a client component and renders this.
 */

export type RecipientStatus = 'sent' | 'failed' | 'pending';

export const RECIPIENT_STATUSES: RecipientStatus[] = ['sent', 'failed', 'pending'];

export interface RecipientRow {
  email: string;
  status: string;
  attempts?: number | null;
  error?: string | null;
  sent_at?: string | null;
}

export interface DeliveryCounts {
  sent: number;
  failed: number;
  pending: number;
  /** Every row on the campaign, whatever its status. */
  total: number;
}

/**
 * 🔴 **`failed` and `pending` are DIFFERENT answers and must not be merged.**
 * Both mean "did not receive it", which is why it is tempting to add them up —
 * and they need opposite actions:
 *
 *   · **failed** — the provider refused it after `CAMPAIGN_MAX_ATTEMPTS`. The
 *     address may be dead, or the send hit a rate limit. Resuming will not
 *     retry it; it needs looking at.
 *   · **pending** — never attempted, because the run was interrupted. Pressing
 *     **Resume** sends to exactly these and nobody else.
 *
 * A single "didn't get it" number would make a resumable campaign look like a
 * broken one, and the owner would re-send to the whole list to fix it — which
 * double-emails everybody who already received it. That is the failure
 * `campaign_recipients` was created to end, so collapsing the two here would
 * undo it at the last step.
 */
export function notDelivered(counts: DeliveryCounts): number {
  return counts.failed + counts.pending;
}

/**
 * True when the campaign can still be finished by pressing Resume.
 *
 * ⚠️ Keyed on `pending`, NOT on the campaign's `status` column. A run killed
 * mid-slice leaves the row saying `sending` for ever, and a row saying `sent`
 * can still have pending recipients if the final count write was the thing
 * that failed. The recipient rows are the truth; the status column is a
 * summary of them.
 */
export function isResumable(counts: DeliveryCounts): boolean {
  return counts.pending > 0;
}

/**
 * One line per recipient, for the clipboard or a CSV.
 *
 * ⚠️ The REASON travels with the address. "37 failed" sends the owner to
 * Resend's dashboard to find out why; "37 failed — 'domain not verified'"
 * answers it on the spot, and that particular reason means none of them were
 * anybody's fault and all 37 should simply be re-sent once it is fixed.
 */
export function recipientLines(rows: RecipientRow[]): string[] {
  return rows.map(r => {
    const why = (r.error || '').trim().replace(/\s+/g, ' ');
    return why ? `${r.email} — ${why}` : r.email;
  });
}

/**
 * Summarise the distinct failure reasons, commonest first.
 *
 * 🔑 One shared cause is the usual case and the most useful thing on the
 * screen: an unverified sending domain or an exhausted rate limit fails
 * hundreds of addresses identically, and reading that once beats scrolling a
 * list of hundreds looking for a pattern.
 */
export function failureReasons(rows: RecipientRow[]): { reason: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) {
    if (r.status !== 'failed') continue;
    const why = (r.error || '').trim().replace(/\s+/g, ' ') || 'No reason recorded';
    m.set(why, (m.get(why) || 0) + 1);
  }
  return [...m.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

/**
 * Subscribers who were **never even queued** for a campaign.
 *
 * 🔴 **The recipient rows cannot show this, and that is the point.** A send
 * truncated by Supabase's 1000-row cap queued 1,000 of 1,200 addresses, so the
 * other ~200 have no row of any status — and every count on the screen is then
 * taken over those 1,000, reporting "1000 of 1000, all delivered". The
 * campaign looks flawless precisely because the missing people are missing.
 * Anything that diffs only within `campaign_recipients` is blind to it.
 *
 * 🔑 **Filtered to people who had already subscribed when the campaign was
 * sent.** Somebody who joined the list afterwards is legitimately absent and
 * must not be reported as missed — otherwise every old campaign accumulates
 * fake victims as the list grows, and the number stops meaning anything.
 *
 * ⚠️ Compared LOWERCASED on both sides. `subscribers.email` is unique and
 * case-sensitive, and older rows predate normalisation, so a case difference
 * would report a delivered address as missed.
 */
export function neverQueued(
  subscribedBefore: { email: string }[],
  queued: { email: string }[],
): string[] {
  const norm = (e: unknown) => String(e ?? '').trim().toLowerCase();
  const had = new Set(queued.map(r => norm(r.email)).filter(Boolean));
  const out = new Set<string>();
  for (const s of subscribedBefore) {
    const e = norm(s.email);
    if (e && !had.has(e)) out.add(e);
  }
  return [...out].sort();
}

/** `sent` / `failed` / `pending`, or null for anything else. */
export function asRecipientStatus(v: unknown): RecipientStatus | null {
  return RECIPIENT_STATUSES.includes(v as RecipientStatus) ? (v as RecipientStatus) : null;
}
