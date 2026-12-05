/**
 * Asking Square which payments have landed, instead of Square telling us.
 *
 * 🔴 **DELIBERATELY POLLING, NOT A WEBHOOK, and the reason is not technical.**
 * A webhook means registering `7ohyea.ca` in Square's dashboard for them to
 * call — a permanent, explicit record of this storefront against the account,
 * which is the one thing the owner asked to avoid while the category question
 * with Square is unresolved. Polling needs no URL: outbound calls only, on a
 * token Square already issued.
 *
 * ⚠️ The cost is lag, and it is genuinely small — nothing here ships within
 * minutes. The one place lag would have mattered is `/pay`, and that asks
 * Square directly at the moment of the click rather than waiting for a sweep.
 *
 * ⚠️ **Server-only**, same rule as `squarePayment.ts`: it reads the token.
 */

import { fetchWithTimeout } from './fetchTimeout';
import {
  squareConfig, squareApiBase, SQUARE_API_VERSION, SQUARE_TIMEOUT_MS,
} from './squarePayment';

export type SquarePaymentSummary = {
  id: string;
  status: string;
  /** Square's `payment_note`, which is where the order number rides. */
  note: string;
  amountCents: number;
  currency: string;
  createdAt: string;
  receiptUrl: string | null;
};

/**
 * 🔴 **ONLY `COMPLETED` IS MONEY.** Square also reports `APPROVED`, which is
 * an authorisation that has not been captured — real-looking, and not funds.
 * Treating it as paid would mark an order shippable against money that may
 * never arrive, which is the one direction this whole module must not get
 * wrong. `PENDING`, `CANCELED` and `FAILED` are self-evident.
 */
export function isSettled(p: { status?: string }): boolean {
  return String(p?.status || '').toUpperCase() === 'COMPLETED';
}

/** Our order number out of Square's note field, normalised for comparison. */
export function noteOrderNumber(note: unknown): string {
  return String(note || '').trim().toUpperCase();
}

/**
 * ⚠️ Compared case-insensitively and trimmed, but otherwise EXACTLY. A
 * "starts with" or "contains" test would match `ORD-ABC` against `ORD-ABC12`,
 * and the whole value of this approach over the old name-and-amount guesswork
 * is that it is exact.
 */
export function paymentMatchesOrder(p: SquarePaymentSummary, orderNumber: string): boolean {
    return !!orderNumber && p.note === noteOrderNumber(orderNumber);
}

export function summarisePayment(raw: unknown): SquarePaymentSummary {
  const r = (raw || {}) as {
    id?: string; status?: string; note?: string; created_at?: string; receipt_url?: string;
    amount_money?: { amount?: number; currency?: string };
  };
  return {
    id: String(r.id || ''),
    status: String(r.status || ''),
    note: noteOrderNumber(r.note),
    amountCents: Number(r.amount_money?.amount ?? 0),
    currency: String(r.amount_money?.currency || ''),
    createdAt: String(r.created_at || ''),
    receiptUrl: r.receipt_url ? String(r.receipt_url) : null,
  };
}

export type PaymentListResult =
  | { ok: true; payments: SquarePaymentSummary[]; truncated: boolean }
  | { ok: false; reason: string; detail: unknown };

/** Pages to follow before giving up. Bounds a runaway, never the normal case. */
export const MAX_PAYMENT_PAGES = 10;

/**
 * Recent payments on the account, newest first.
 *
 * 🔴 **It FOLLOWS THE CURSOR and reports `truncated` when it runs out of
 * pages.** Taking the first page and stopping is the Supabase 1000-row cap in
 * a new place: it looks identical to "there were no more payments", and the
 * ones it drops are real customers whose orders would silently stay unpaid.
 */
export async function listRecentPayments(sinceIso: string): Promise<PaymentListResult> {
  const cfg = squareConfig();
  if (!cfg.configured) {
    return { ok: false, reason: 'not-configured', detail: { missing: cfg.missing } };
  }

  const payments: SquarePaymentSummary[] = [];
  let cursor = '';

  for (let page = 0; page < MAX_PAYMENT_PAGES; page++) {
    const qs = new URLSearchParams({
      begin_time: sinceIso,
      sort_order: 'DESC',
      limit: '100',
      location_id: cfg.locationId,
    });
    if (cursor) qs.set('cursor', cursor);

    let res: Response;
    try {
      res = await fetchWithTimeout(
        `${squareApiBase(cfg.environment)}/v2/payments?${qs.toString()}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${cfg.accessToken}`,
            'Square-Version': SQUARE_API_VERSION,
          },
        },
        SQUARE_TIMEOUT_MS,
      );
    } catch (err) {
      return { ok: false, reason: 'network', detail: err instanceof Error ? err.message : String(err) };
    }

    let parsed: unknown = null;
    try { parsed = await res.json(); } catch { /* handled as a bad body below */ }
    if (!res.ok) return { ok: false, reason: `http-${res.status}`, detail: parsed };

    const body = (parsed || {}) as { payments?: unknown[]; cursor?: string };
    // ⚠️ An absent `payments` array is a legitimate empty page, not a fault:
    // Square omits the key entirely when nothing matches the window.
    for (const raw of body.payments || []) payments.push(summarisePayment(raw));

    cursor = String(body.cursor || '');
    if (!cursor) return { ok: true, payments, truncated: false };
  }

  // Ran out of pages with a cursor still outstanding. Report what we have and
  // SAY SO — a caller that treats this as the whole list leaves the oldest
  // payments in the window unmatched for ever.
  return { ok: true, payments, truncated: true };
}

/**
 * Pair up a batch of pending orders with the payments that settle them.
 *
 * 🔴 **ONE listing for every order, not one listing per order.** The sweep
 * runs against every unpaid card order in the window, and asking Square once
 * per order would be dozens of calls a run against an account whose rate limit
 * nobody here can see. `/pay` keeps its single-order lookup because it is
 * answering about one order while a customer waits.
 *
 * ⚠️ `payments` is expected NEWEST FIRST (`listRecentPayments` sorts DESC), so
 * `find` takes the most recent settled payment carrying that order number. An
 * order should only ever have one; if it has two, the newer is the one a
 * refund or a dispute would be about.
 */
export function matchPaymentsToOrders<T extends { order_number: string }>(
  orders: T[],
  payments: SquarePaymentSummary[],
): Array<{ order: T; payment: SquarePaymentSummary }> {
  const settled = payments.filter(isSettled);
  const pairs: Array<{ order: T; payment: SquarePaymentSummary }> = [];
  for (const order of orders) {
    const hit = settled.find(p => paymentMatchesOrder(p, order.order_number));
    if (hit) pairs.push({ order, payment: hit });
  }
  return pairs;
}

/**
 * The one payment that settles a given order, if Square has it.
 *
 * Used by `/pay` at the moment a customer clicks, which is what removes the
 * polling lag from the only place it could cost money — somebody paying twice
 * in the minutes before a sweep catches up.
 */
export async function findSettledPaymentForOrder(
  orderNumber: string,
  sinceIso: string,
): Promise<{ ok: true; payment: SquarePaymentSummary | null } | { ok: false; reason: string; detail: unknown }> {
  const listed = await listRecentPayments(sinceIso);
  if (!listed.ok) return listed;
  const hit = listed.payments.find(p => isSettled(p) && paymentMatchesOrder(p, orderNumber));
  return { ok: true, payment: hit || null };
}
