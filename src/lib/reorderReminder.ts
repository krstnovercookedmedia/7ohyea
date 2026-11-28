/**
 * The reorder reminder (item 7c, owner-approved 2026-11-28 brief).
 *
 * One email, a few weeks after a customer's most recent order arrived, linking
 * to /account where "Buy it again" lives. It is a COMMERCIAL message under CASL,
 * so it goes only to addresses currently on `subscribers` (express consent) and
 * not on `email_suppressions`, and it carries a working signed unsubscribe link.
 *
 * Import-free and clock-free (the clock is a parameter), so every rule below is
 * a pure function the tests drive directly. The cron in
 * `src/app/api/cron/reorder-reminder/route.ts` does the I/O.
 */

/** Days after the delivery moment before the reminder goes. ⚠️ Owner to confirm timing. */
export const REORDER_REMINDER_DAYS = 21;

/**
 * The OLDEST delivery moment still worth a reminder. Without an upper bound the
 * first deploy would email every customer whose last order was last year —
 * hundreds of mails to people who have gone quiet, from a sending domain whose
 * reputation is weeks old. Past this, the customer is simply not reminded.
 */
export const REORDER_REMINDER_MAX_AGE_DAYS = 45;

/** Sends per run. Paced sends; the rest go tomorrow. */
export const REORDER_MAX_PER_RUN = 100;

export const REORDER_SUBJECT = 'Time to restock?';

const DAY_MS = 86_400_000;

export interface ReorderOrderRow {
  id: string;
  order_number?: string | null;
  email: string | null;
  created_at: string | null;
  fulfillment_status?: string | null;
  payment_status?: string | null;
  delivery_status?: string | null;
  delivery_checked_at?: string | null;
  reorder_reminded_at?: string | null;
}

export interface ReorderCandidate {
  orderId: string;
  orderNumber: string | null;
  email: string;
  anchor: string;
}

function norm(e: string | null | undefined): string {
  return String(e || '').trim().toLowerCase();
}

function ms(s: string | null | undefined): number {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? t : NaN;
}

/**
 * When the parcel can be taken to have arrived.
 *
 * `orders` has NO `delivered_at` and no shipped/fulfilled timestamp (checked
 * against schema.sql and every migration). What it has:
 * - `delivery_checked_at` — stamped by /api/cron/track-shipments each time it
 *   reads the carrier, and it stops re-checking once a parcel is `delivered`.
 *   So for a delivered order it is the moment delivery was OBSERVED, at most a
 *   day after the real one. That is the best delivery moment available.
 * - `created_at` otherwise. A fulfilled order that never reports delivered
 *   (no tracking, a local drop-off, a carrier we cannot read) is anchored on
 *   the order date, which makes the reminder a few days EARLY rather than never.
 * ⚠️ NOT `updated_at` — it moves on every admin edit, including the
 *   `reorder_reminded_at` stamp itself.
 */
export function deliveryAnchor(o: ReorderOrderRow): number {
  if (o.delivery_status === 'delivered') {
    const d = ms(o.delivery_checked_at);
    if (Number.isFinite(d)) return d;
  }
  return ms(o.created_at);
}

/**
 * The orders that count as a customer's purchases when finding the MOST RECENT
 * one. A cancelled order was never a purchase; one that failed payment neither.
 * A PENDING one does count — someone with an unpaid order placed last night has
 * just ordered, and reminding them to reorder is wrong.
 */
function countsAsOrder(o: ReorderOrderRow): boolean {
  return o.fulfillment_status !== 'cancelled' && o.payment_status !== 'failed';
}

/**
 * The "last-order date" per address, computed at run time from `orders`.
 * 🔑 Deliberately NOT a stored column: `orders` is authoritative, a copy on
 * another table would go stale the first time an order was cancelled, deleted
 * or edited in /admin, and this is read once a day. Keyed by lowercased email,
 * because checkout stores the address as typed.
 */
export function latestOrderByEmail(orders: ReorderOrderRow[]): Map<string, ReorderOrderRow> {
  const latest = new Map<string, ReorderOrderRow>();
  for (const o of orders) {
    const e = norm(o.email);
    if (!e || !countsAsOrder(o)) continue;
    const t = ms(o.created_at);
    if (!Number.isFinite(t)) continue;
    const cur = latest.get(e);
    // Ties break on id so the answer does not depend on row order.
    if (!cur || t > ms(cur.created_at) || (t === ms(cur.created_at) && o.id > cur.id)) latest.set(e, o);
  }
  return latest;
}

/**
 * Who gets a reminder today.
 *
 * Eligible only if ALL of:
 * - the order is the customer's MOST RECENT (any newer order means they have
 *   already come back),
 * - it shipped (`fulfilled`) and was not refunded,
 * - its delivery moment is ≥ REORDER_REMINDER_DAYS and ≤ MAX_AGE_DAYS ago,
 * - that order has not been reminded already — its order number is not in
 *   `reminded`, the set of order numbers `email_log` holds a sent
 *   `reorder_reminder` for (see the cron for why the log, not a column),
 * - the address is in `subscribers` NOW (CASL express consent) and is not
 *   suppressed.
 *
 * `subscribed` and `suppressed` must be lowercased sets.
 */
export function selectReorderReminders(
  orders: ReorderOrderRow[],
  opts: { subscribed: Set<string>; suppressed: Set<string>; reminded: Set<string>; now: number; limit?: number },
): ReorderCandidate[] {
  const { subscribed, suppressed, reminded, now } = opts;
  const minAge = REORDER_REMINDER_DAYS * DAY_MS;
  const maxAge = REORDER_REMINDER_MAX_AGE_DAYS * DAY_MS;
  const out: ReorderCandidate[] = [];
  for (const [email, o] of latestOrderByEmail(orders)) {
    if (o.fulfillment_status !== 'fulfilled') continue;
    if (o.payment_status === 'refunded') continue;
    if (o.reorder_reminded_at) continue;
    // No order number means nothing to dedup on, so nothing proves tomorrow
    // won't send it again. Skipped rather than risked.
    if (!o.order_number || reminded.has(o.order_number)) continue;
    if (!subscribed.has(email) || suppressed.has(email)) continue;
    const anchor = deliveryAnchor(o);
    if (!Number.isFinite(anchor)) continue;
    const age = now - anchor;
    if (age < minAge || age > maxAge) continue;
    out.push({ orderId: o.id, orderNumber: o.order_number ?? null, email, anchor: new Date(anchor).toISOString() });
  }
  // Oldest first, so the ones closest to falling out of the window go first
  // when the per-run cap bites.
  out.sort((a, b) => a.anchor.localeCompare(b.anchor));
  return opts.limit != null ? out.slice(0, opts.limit) : out;
}

/**
 * The earliest `created_at` the cron must read. Any order NEWER than a
 * candidate is also newer than this, so "most recent per email" computed over
 * this range is the true most recent. The extra 30 days covers an order created
 * well before it was observed delivered.
 */
export function readSince(now: number): string {
  return new Date(now - (REORDER_REMINDER_MAX_AGE_DAYS + 30) * DAY_MS).toISOString();
}

/**
 * Guarantee the signed unsubscribe link is in the email even if somebody edits
 * `{{unsubscribeUrl}}` out of the template in /admin → Emails. A commercial
 * message without a working unsubscribe is a CASL breach, and a template edit
 * is exactly how it would silently happen.
 */
export function ensureUnsubscribe(html: string, unsubUrl: string): string {
  if (html.includes(unsubUrl)) return html;
  const line = `<p style="margin:16px 32px;font-size:12px;color:#9ca3af">You're getting this because you subscribed to 7OHYEA emails. <a href="${unsubUrl}" style="color:#9ca3af;text-decoration:underline">Unsubscribe</a>. For laboratory and research use only.</p>`;
  return html.includes('</body>') ? html.replace('</body>', `${line}</body>`) : html + line;
}
