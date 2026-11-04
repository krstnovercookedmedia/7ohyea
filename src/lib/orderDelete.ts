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
 * nor a number. So `label_txn` and `label_url` count too.
 *
 * ⚠️ Both are optional columns — they arrive with migrations that are applied
 * by hand — so their ABSENCE must never be read as "no label". The caller reads
 * the row with `select('*')`, which tolerates a missing column, and an
 * `undefined` here simply fails to prove a shipment either way; the
 * `tracking_number` test is what carries the common case.
 *
 * ## 🔴 A shipping number is a CONFIRMATION, not a refusal (changed 2026-11-04)
 *
 * It was an outright block until now, on the original instruction *"only allow
 * deletion of orders that has no shipping#"*, and the reasoning recorded here
 * was that the row is "the only record on our side that the money was spent".
 * The owner has reversed it: *"need to still be able to delete an order that
 * has a shipping label printed for it"*.
 *
 * 🔑 **The money argument was weaker than it read, and the reason is worth
 * keeping.** Deletion already requires `fulfillment_status === 'cancelled'`,
 * and `statusEffects()` returns `refundLabel: releaseStock` — so **cancelling
 * has already ATTEMPTED the postage refund**, and its outcome is sitting in
 * `orders.label_refund` by the time the row is deletable. Deleting therefore
 * costs nothing further; what it destroys is a *copy* of a record whose
 * authoritative version is the carrier account, where the billing lives.
 *
 * 🔴 **So it is downgraded, NOT removed.** The caller must pass
 * `{ confirmShipping: true }` — an explicit acknowledgement for the specific
 * rows that carry a label — and without it these rows are refused exactly as
 * before. Two things that buys, both of which deleting the check outright
 * would lose:
 *
 *   - **The bulk bar cannot sweep one in by accident.** It deletes "the
 *     cancelled rows currently on screen", and a shipped order among them must
 *     be a decision rather than a side effect of a filter.
 *   - **A hand-shaped request still cannot do it silently**, which is the
 *     property the server-side re-check exists for in the first place.
 *
 * ⚠️ `confirmShipping` does NOT weaken anything else. `not_cancelled` and
 * `not_found` ignore it — the stock argument below is untouched, and a flag in
 * a request body must never be able to strand a reservation.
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
  /**
   * What the refund attempted at cancel time came back with — `success`,
   * `queued` (Shippo refunds asynchronously), `error`, or absent if there was
   * no label to refund. Read only to TELL the admin; it never gates anything,
   * because a failed refund is a reason to look at the carrier account, not a
   * reason to keep a row the owner has asked to remove.
   */
  label_refund?: string | null;
}

/** Why an order cannot be deleted. `null` means it can. */
export type DeleteRefusal = 'not_found' | 'not_cancelled' | 'has_shipping';

/**
 * `confirmShipping` acknowledges, for this request, that rows carrying a label
 * are meant to go too. Deliberately an object rather than a positional boolean:
 * `orderDeleteRefusal(o, true)` reads as nothing at the call site, and the one
 * thing this flag must never do is get passed by accident.
 */
export interface DeleteOptions {
  confirmShipping?: boolean;
}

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

export function orderDeleteRefusal(
  o: DeletableOrder | null | undefined,
  opts?: DeleteOptions,
): DeleteRefusal | null {
  if (!o) return 'not_found';
  // ⚠️ Checked BEFORE the shipping test and deliberately NOT subject to
  // `confirmShipping`: deleting a pending order strands its stock reservation
  // for ever, and no flag in a request body may buy that.
  if (String(o.fulfillment_status || '') !== 'cancelled') return 'not_cancelled';
  // `=== true` rather than truthy. The value arrives from a JSON body, where
  // the string "false" is truthy — the `z.coerce.boolean()` trap recorded on
  // the checkout opt-in, on a field whose whole job is to be hard to set.
  if (shippingRef(o) && opts?.confirmShipping !== true) return 'has_shipping';
  return null;
}

export function canDeleteOrder(
  o: DeletableOrder | null | undefined,
  opts?: DeleteOptions,
): boolean {
  return orderDeleteRefusal(o, opts) === null;
}

/**
 * Whether this row needs the extra acknowledgement — i.e. it is deletable, but
 * only once somebody has said so about its label.
 *
 * 🔑 The UI needs this as its own question, because "show the Delete button"
 * and "send `confirmShipping`" are now different conditions. Deriving it at a
 * call site means writing `cancelled && shippingRef(o)` out again, which is the
 * `trackingUrl()` duplication this file already exists to avoid.
 */
export function needsShippingConfirm(o: DeletableOrder | null | undefined): boolean {
  return orderDeleteRefusal(o) === 'has_shipping';
}

/**
 * One line about the postage for the confirm dialog, or null when there is no
 * label to describe.
 *
 * 🔴 It states what happened to the REFUND, not just that a label exists. The
 * question the admin actually has at this moment is "am I throwing money
 * away?", and the honest answer is already known: cancelling attempted the
 * refund and `label_refund` holds the outcome. A dialog that says only "this
 * has a label" leaves them to guess, and the safe guess is to not press the
 * button — which is the workflow being unblocked.
 */
export function labelRefundNote(o: DeletableOrder | null | undefined): string | null {
  const ref = shippingRef(o);
  if (!ref) return null;
  const state = String(o?.label_refund || '').trim().toLowerCase();
  const head = `${ref} — postage was bought on this order.`;
  switch (state) {
    case 'success':
      return `${head} The label was refunded when it was cancelled.`;
    case 'queued':
      // Shippo refunds asynchronously, so `queued` is in-progress rather than
      // a failure — saying "refunded" here would be a claim we cannot support.
      return `${head} Its refund was submitted when it was cancelled and had not settled yet.`;
    case 'error':
      return `${head} ⚠️ Its refund FAILED — check the carrier account before deleting this, because the row is where the transaction id is.`;
    default:
      // Includes a label bought before `label_refund` existed, and one whose
      // cancel predates the provider fix. Neither proves a refund either way.
      return `${head} There is no record of its refund settling — the carrier account is the place to check.`;
  }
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
  opts?: DeleteOptions,
): { deletable: DeletableOrder[]; refused: { id: string; order_number: string | null; reason: DeleteRefusal; message: string }[] } {
  const deletable: DeletableOrder[] = [];
  const refused: { id: string; order_number: string | null; reason: DeleteRefusal; message: string }[] = [];
  for (const id of ids) {
    const o = byId.get(id);
    const reason = orderDeleteRefusal(o, opts);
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
    // ⚠️ Rewritten 2026-11-04, in the change that made it false. This used to
    // end "It is kept as the record of that", which is now a lie: the row CAN
    // go. A refusal message that describes a permanent rule when the rule has
    // become a confirmable one sends the reader looking for a setting that
    // does not exist — so it names the acknowledgement instead.
    case 'has_shipping':
      return `${label} has a shipping number (${shippingRef(o) || 'a label was bought'}), so deleting it needs to be confirmed on its own. Use Delete on that row and confirm the label.`;
  }
}
