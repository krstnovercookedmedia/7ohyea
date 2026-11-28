import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizePostal } from './postal';
import { fetchAllRows } from './pagedRows';
import { reportError } from './report';

// 🔴 ONE USE PER SHIPPING ADDRESS (owner, 2026-11-28, for the BF15 Black
// Friday code): "if they use the same shipping address it will block them from
// using it more than once". The existing per-person limit is keyed on the
// account and the (normalised) email, and both are free to make more of. An
// address is not: a second account still has to ship somewhere, and the parcel
// has to reach the same door.
//
// It applies ONLY to codes ticked "One-time use per account" in /admin
// (`login_required`), using that same limit (`per_account_limit`, default 1).
// For those, "one per customer" now means one per account, per inbox AND per
// delivery address. An UNTICKED code is saved with per_account_limit NULL and
// is meant to be reusable — limiting it per address would refuse a returning
// customer on a code the owner set up to be used again (caught in review).
//
// What counts as the same address — `addressKey()`:
// - postal code with spacing/hyphen/case removed (`V9T 5V3` = `v9t5v3`),
// - street lowercased, punctuation stripped, common words abbreviated
//   (`123 Main Street` = `123 main st.`),
// - the unit, with its label dropped (`Apt 4` = `#4` = `unit 4`), so two
//   flats in one building stay two households.
// It is deliberately NOT fuzzy beyond that: a false match refuses a real
// customer's discount at the till, which is worse than missing a determined
// one who types a different unit number.
//
// ⚠️ It FAILS OPEN — a lookup error lets the order through and is reported
// (`coupon.address.lookup`). Blocking a sale over a database blip costs more
// than one extra discount, the same trade `welcomeCodeRefusal` makes.
//
// ⚠️ A CANCELLED earlier order does not count: the discount was never really
// spent, and the customer is usually placing the corrected order.

const WORDS: Record<string, string> = {
  street: 'st', avenue: 'ave', av: 'ave', road: 'rd', drive: 'dr', boulevard: 'blvd',
  crescent: 'cres', court: 'ct', place: 'pl', lane: 'ln', highway: 'hwy', terrace: 'terr',
  parkway: 'pkwy', circle: 'cir', square: 'sq', trail: 'trl', way: 'way',
  north: 'n', south: 's', east: 'e', west: 'w',
  northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw',
};

function words(v: unknown): string {
  return String(v ?? '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/).filter(Boolean)
    .map(w => WORDS[w] ?? w)
    .join(' ');
}

function unitKey(v: unknown): string {
  return words(v).split(' ')
    .filter(w => !['apt', 'apartment', 'unit', 'suite', 'ste', 'no', 'number', 'bsmt', 'basement'].includes(w))
    .join(' ');
}

export interface AddressLike { street?: unknown; unit?: unknown; postal?: unknown }

/** A comparable key for one delivery address, or null when it is too incomplete to compare. */
export function addressKey(a: AddressLike | null | undefined): string | null {
  if (!a) return null;
  const postal = normalizePostal(String(a.postal ?? ''));
  const street = words(a.street);
  if (!postal || !street) return null;
  return `${postal}|${street}|${unitKey(a.unit)}`;
}

interface PriorOrder {
  address: AddressLike | null;
  fulfillment_status: string | null;
  payment_status: string | null;
}

/** How many earlier, not-cancelled orders used `code` and shipped to `address`. Pure. */
export function priorUsesAtAddress(orders: PriorOrder[], address: AddressLike): number {
  const key = addressKey(address);
  if (!key) return 0;
  return orders.filter(o =>
    o.fulfillment_status !== 'cancelled' && o.payment_status !== 'cancelled' && addressKey(o.address) === key,
  ).length;
}

/**
 * A message refusing the code when this address has already used it up to
 * `limit` times, or null to let it through. Never throws.
 */
export async function couponAddressRefusal(
  sb: SupabaseClient,
  code: string | undefined,
  address: AddressLike | undefined,
  limit: number,
): Promise<string | null> {
  if (!code || !address || !addressKey(address)) return null;
  const clean = String(code).trim().toUpperCase();
  try {
    // PAGED — a popular code can pass 1000 orders, and a capped read would
    // quietly stop seeing the oldest ones (pagedRows.ts).
    const read = await fetchAllRows<PriorOrder>(
      (from, to) => sb.from('orders')
        .select('address, fulfillment_status, payment_status', { count: 'exact' })
        .eq('discount_code', clean)
        .range(from, to),
    );
    if (read.error || read.truncated) {
      await reportError('coupon.address.lookup', read.error || 'orders read truncated', { alert: false, detail: { code: clean } });
      return null;
    }
    if (priorUsesAtAddress(read.rows, address) >= Math.max(1, limit)) {
      return 'This code has already been used for an order to this shipping address. Please remove the code to continue.';
    }
    return null;
  } catch (e) {
    await reportError('coupon.address.lookup', e, { alert: false, detail: { code: clean } });
    return null;
  }
}
