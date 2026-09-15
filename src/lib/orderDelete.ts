/**
 * Which orders may be deleted outright, and why the rest may not.
 *
 * Asked for 2026-09-15: *"a way to delete cancelled orders in the backend, only
 * allow deletion of orders that has no shipping#"*. Until now `orders` had no
 * delete anywhere — the two times the table was cleared, it was done by hand in
 * the SQL editor, and both times the *hard* part was not the DELETE.
 *
 * 🔴 **The rule is enforced on the SERVER, not by hiding a button.** The panel
 * only renders Delete on rows that pass, but `/api/orders` re-reads the row and
 * decides for itself — a request carrying an order id is trivially shaped by
 * hand, and this is the one admin action with no undo of any kind.
 *
 * ## Why cancelled only
 *
 * Not tidiness. A cancelled order has already given its stock back
 * (`statusEffects` → `releaseStock`) and already had its loyalty ledger
 * reversed, so deleting the row moves neither. Deleting a *pending* order would
 * strand its reservation for ever: `release_stock()` is driven by the order
 * row, so once the row is gone nothing can ever hand those units back and the
 * shelf count is permanently short, with nothing on any screen saying why.
 * Cancel first, then delete — which is two clicks and leaves the stock correct.
 *
 * ## Why "no shipping number" is broader than `tracking_number`
 *
 * A label having been bought is the thing that matters, and `tracking_number`
 * is not a reliable witness to it: the fulfilment write after a purchase can
 * fail on its own (`shipping.label.fulfil_unsaved`), which leaves postage paid,
 * a real shipment at the carrier, and an order row carrying neither a carrier
 * nor a number. Deleting that row destroys the only record on our side that the
 * money was spent. So `label_txn` and `label_url` count too.
 *
 * ⚠️ Both are optional columns — they arrive with migrations that are applied
 * by hand — so their ABSENCE must never be read as "no label". The caller reads
 * the row with `select('*')`, which tolerates a missing column, and an
 * `undefined` here simply fails to prove a shipment either way; the
 * `tracking_number` test is what carries the common case.
 */

export interface DeletableOrder {
  id?: string | null;
  order_number?: string | null;
  payment_status?: string | null;
  fulfillment_status?: string | null;
  tracking_number?: string | null;
  carrier?: string | null;
  /** Present once 2026_08_order_cancel.sql is applied. */
  label_txn?: string | null;
  /** Present once 2026_08_order_label_url.sql is applied. */
  label_url?: string | null;
}

/** Why an order cannot be deleted. `null` means it can. */
export type DeleteRefusal = 'not_found' | 'not_cancelled' | 'has_shipping';

/**
 * The most rows one request may delete.
 *
 * A bound on a hostile or fat-fingered request rather than a workflow limit —
 * the panel only ever sends the cancelled rows currently on screen. Deliberately
 * lower than the subscribers cap (500): a subscriber row is one address and this
 * is a customer's whole order history.
 */
export const MAX_DELETE = 100;

function blank(v: unknown): boolean {
  return String(v ?? '').trim() === '';
}

/**
 * The shipping number on the order, if there is anything that counts as one.
 * Returned rather than a boolean so a refusal can quote it — "this one has a
 * shipping number" is an assertion the reader can check against the row in
 * front of them, and telling them *which* is what makes it checkable.
 */
export function shippingRef(o: DeletableOrder | null | undefined): string | null {
  if (!blank(o?.tracking_number)) return String(o!.tracking_number).trim();
  if (!blank(o?.label_txn)) return String(o!.label_txn).trim();
  if (!blank(o?.label_url)) return 'a purchased label';
  return null;
}

export function orderDeleteRefusal(o: DeletableOrder | null | undefined): DeleteRefusal | null {
  if (!o) return 'not_found';
  if (String(o.fulfillment_status || '') !== 'cancelled') return 'not_cancelled';
  if (shippingRef(o)) return 'has_shipping';
  return null;
}

export function canDeleteOrder(o: DeletableOrder | null | undefined): boolean {
  return orderDeleteRefusal(o) === null;
}

/**
 * Plain English for a refusal, naming the order and the specific blocker.
 *
 * The admin sees this after pressing a button, so "Unauthorized"-style vagueness
 * just makes them press it again. Each message also says what to do instead,
 * because in both cases there IS something.
 */
/**
 * Split the requested ids into what may go and what may not.
 *
 * 🔑 **Pure, and a function rather than a loop in the route, so the rule can be
 * TESTED rather than grepped for.** The first version of this lived inline and
 * the test asserted that `orderDeleteRefusal` was *mentioned* above the delete —
 * which a mutation to `if (false)` sails straight through, sending every
 * refused order into the deletable list while the test stayed green. A
 * text-matching guard cannot see a disabled branch; running the code can.
 *
 * Takes the rows keyed by id rather than an array so a requested id with no row
 * behind it is `not_found` instead of silently vanishing from both lists —
 * "nothing happened and nothing said so" is the outcome this whole route is
 * written against.
 */
export function partitionDeletable(
  ids: string[],
  byId: Map<string, DeletableOrder>,
): { deletable: DeletableOrder[]; refused: { id: string; order_number: string | null; reason: DeleteRefusal; message: string }[] } {
  const deletable: DeletableOrder[] = [];
  const refused: { id: string; order_number: string | null; reason: DeleteRefusal; message: string }[] = [];
  for (const id of ids) {
    const o = byId.get(id);
    const reason = orderDeleteRefusal(o);
    if (reason) refused.push({ id, order_number: o?.order_number ?? null, reason, message: refusalMessage(reason, o) });
    else deletable.push(o!);
  }
  return { deletable, refused };
}

export function refusalMessage(reason: DeleteRefusal, o?: DeletableOrder | null): string {
  const label = o?.order_number ? `Order ${o.order_number}` : 'That order';
  switch (reason) {
    case 'not_found':
      return 'That order no longer exists — it may already have been deleted. Reload the list.';
    case 'not_cancelled':
      return `${label} is not cancelled. Cancel it first: that is what puts its stock back on the shelf and reverses any loyalty points, and deleting the row cannot do either.`;
    case 'has_shipping':
      return `${label} has a shipping number (${shippingRef(o) || 'a label was bought'}), so postage was paid on it. It is kept as the record of that.`;
  }
}
