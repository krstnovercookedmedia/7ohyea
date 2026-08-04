import { SupabaseClient } from '@supabase/supabase-js';
import { reportError } from './report';

// Inventory reservation. products.stock is NULL for untracked products, which
// means unlimited — so this is inert until the owner sets counts in /admin.

export interface OrderLine { id: string; qty: number; pack?: number }

/**
 * Real unit count per product for a set of order lines.
 *
 * `qty` is the number of packs and `pack` the units in each, so a customer
 * buying 2 x 10-pack consumes 20 units, not 2. Getting this wrong would let a
 * bulk order drain twenty times less stock than it ships.
 */
export function unitsFor(items: OrderLine[]): { id: string; units: number }[] {
  const totals = new Map<string, number>();
  for (const { id, qty, pack = 1 } of items) {
    const units = Math.max(0, Math.floor(Number(qty) || 0)) * Math.max(1, Math.floor(Number(pack) || 1));
    if (!id || units <= 0) continue;
    totals.set(id, (totals.get(id) ?? 0) + units);
  }
  return [...totals].map(([id, units]) => ({ id, units }));
}

export interface ReserveResult {
  ok: boolean;
  /** Product that couldn't be satisfied, when ok is false. */
  failedId?: string;
  available?: number;
}

/**
 * Atomically reserve stock for an order, or report which line fell short.
 *
 * Fails OPEN. If the RPC is missing or the call errors, the order proceeds and
 * the failure is reported — the same posture as the rest of the checkout path.
 * Blocking every sale because inventory bookkeeping is unavailable would be a
 * far worse outcome than briefly risking an oversell, and it also means this
 * can deploy before its migration is applied without taking checkout down.
 */
export async function reserveStock(sb: SupabaseClient, items: OrderLine[]): Promise<ReserveResult> {
  const lines = unitsFor(items);
  if (lines.length === 0) return { ok: true };
  try {
    const { data, error } = await sb.rpc('reserve_stock', { p_items: lines });
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('reserve_stock returned no row');
    if (row.ok) return { ok: true };
    return { ok: false, failedId: String(row.failed_id ?? ''), available: Number(row.available) || 0 };
  } catch (e) {
    void reportError('stock.reserve', e, { detail: { lines } });
    return { ok: true }; // fail open — see above
  }
}

/** Return stock to the shelf when an order is cancelled or refunded. */
export async function releaseStock(sb: SupabaseClient, items: OrderLine[]): Promise<void> {
  const lines = unitsFor(items);
  if (lines.length === 0) return;
  try {
    const { error } = await sb.rpc('release_stock', { p_items: lines });
    if (error) throw new Error(error.message);
  } catch (e) {
    // Worth an alert: unreleased stock silently makes a product look sold out.
    void reportError('stock.release', e, { detail: { lines } });
  }
}
