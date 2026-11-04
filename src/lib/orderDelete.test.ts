import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  canDeleteOrder, orderDeleteRefusal, partitionDeletable, refusalMessage,
  shippingRef, needsShippingConfirm, labelRefundNote, MAX_DELETE,
} from './orderDelete';

// Deleting an order is the only action in the admin panel with no undo of any
// kind: Cancel can be re-paid, "Mark paid" has "Not paid", this has nothing.
// Every guard here is therefore about what must NEVER be deleted.
//
// ⚠️ The shipping rule MOVED on 2026-11-04 and the assertions below moved with
// it, per the standing rule that a test asserting removed behaviour is
// rewritten in the change that removes it — otherwise the suite goes red and
// then goes unread. It began as the ask of 2026-09-15 (*"only allow deletion of
// orders that has no shipping#"*) and the owner reversed it: *"need to still be
// able to delete an order that has a shipping label printed for it"*.
//
// 🔑 What is unchanged, and is what these tests are really for: a labelled
// order is STILL refused unless the caller explicitly confirms it, and no
// confirmation unlocks anything else. The rule was downgraded from a block to
// an acknowledgement, not deleted.

const cancelled = { id: 'a', order_number: 'ORD-1', fulfillment_status: 'cancelled', payment_status: 'pending' };

function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

describe('which orders may be deleted', () => {
  it('allows a cancelled order with no shipping number', () => {
    expect(canDeleteOrder(cancelled)).toBe(true);
    expect(orderDeleteRefusal(cancelled)).toBeNull();
  });

  it('🔴 refuses anything that is not cancelled', () => {
    // Not tidiness. A cancelled order has already released its stock; a pending
    // one has NOT, and `release_stock()` is driven by the order row — so once
    // the row is gone nothing can ever hand those units back and the shelf
    // count is permanently short with nothing on screen saying why.
    for (const status of ['unfulfilled', 'fulfilled', '', undefined, null]) {
      expect(orderDeleteRefusal({ ...cancelled, fulfillment_status: status }), String(status)).toBe('not_cancelled');
    }
  });

  it('🔴 refuses an order carrying a tracking number UNLESS it is confirmed', () => {
    const shipped = { ...cancelled, tracking_number: '520726276105' };
    expect(orderDeleteRefusal(shipped)).toBe('has_shipping');
    expect(orderDeleteRefusal(shipped, {})).toBe('has_shipping');
    expect(orderDeleteRefusal(shipped, { confirmShipping: false })).toBe('has_shipping');
    expect(orderDeleteRefusal(shipped, { confirmShipping: true })).toBeNull();
  });

  it('🔴 counts a bought label as a shipping number even with no tracking number', () => {
    // `tracking_number` is not a reliable witness that postage was paid: the
    // fulfilment write after a purchase can fail on its own
    // (`shipping.label.fulfil_unsaved`), which leaves a real shipment at the
    // carrier and an order row with neither carrier nor number. That row still
    // needs confirming before it goes.
    expect(orderDeleteRefusal({ ...cancelled, label_txn: 'shp_123' })).toBe('has_shipping');
    expect(orderDeleteRefusal({ ...cancelled, label_url: 'https://example.com/label.pdf' })).toBe('has_shipping');
    expect(canDeleteOrder({ ...cancelled, label_txn: 'shp_123' }, { confirmShipping: true })).toBe(true);
  });

  it('🔴 confirming the LABEL unlocks nothing else', () => {
    // The flag arrives in a request body, so it has to be incapable of buying
    // anything but the one thing it names. `not_cancelled` is the dangerous
    // one: deleting a pending order strands its stock reservation for ever,
    // and `release_stock()` is driven by the row that would be gone.
    for (const status of ['unfulfilled', 'fulfilled', '', undefined, null]) {
      expect(
        orderDeleteRefusal({ ...cancelled, fulfillment_status: status }, { confirmShipping: true }),
        String(status),
      ).toBe('not_cancelled');
    }
    expect(orderDeleteRefusal(null, { confirmShipping: true })).toBe('not_found');
    expect(orderDeleteRefusal(undefined, { confirmShipping: true })).toBe('not_found');
  });

  it('🔴 only the BOOLEAN true confirms — not a truthy string', () => {
    // The value comes off a JSON body, where "false" is truthy. This is the
    // `z.coerce.boolean()` trap the checkout opt-in already records, on the one
    // field here whose entire purpose is to be hard to set by accident.
    const shipped = { ...cancelled, tracking_number: '123' };
    for (const v of ['false', 'true', 1, 'yes', {}, []] as unknown[]) {
      expect(
        orderDeleteRefusal(shipped, { confirmShipping: v as boolean }),
        JSON.stringify(v),
      ).toBe('has_shipping');
    }
  });

  it('needsShippingConfirm marks exactly the rows the dialog must name', () => {
    expect(needsShippingConfirm(cancelled)).toBe(false);
    expect(needsShippingConfirm({ ...cancelled, tracking_number: '123' })).toBe(true);
    // Not a stand-in for "is deletable": an uncancelled row is refused for a
    // different reason and must not be reported as merely needing a tick.
    expect(needsShippingConfirm({ ...cancelled, fulfillment_status: 'fulfilled', tracking_number: '1' })).toBe(false);
  });

  it('🔴 labelRefundNote tells the admin what happened to the POSTAGE', () => {
    // The question at the moment of pressing Delete is "am I throwing money
    // away?", and it is already answered: cancelling attempted the refund and
    // `label_refund` holds the outcome. A dialog that says only "this had a
    // label" leaves them to guess, and the safe guess is to not press it.
    expect(labelRefundNote(cancelled)).toBeNull();
    expect(labelRefundNote({ ...cancelled, tracking_number: '123', label_refund: 'success' })).toMatch(/refunded/i);
    // `queued` is Shippo's async in-progress state, so it must NOT claim the
    // refund landed — that is a statement we cannot support.
    const queued = labelRefundNote({ ...cancelled, tracking_number: '123', label_refund: 'queued' })!;
    expect(queued).toMatch(/not settled|had not settled/i);
    expect(queued).not.toMatch(/was refunded/i);
    expect(labelRefundNote({ ...cancelled, tracking_number: '123', label_refund: 'error' })).toMatch(/FAILED/);
    // No column, or a label bought before `label_refund` existed: neither
    // proves a refund either way, so it may not imply one.
    const unknown = labelRefundNote({ ...cancelled, tracking_number: '123' })!;
    expect(unknown).toMatch(/no record/i);
    expect(unknown).not.toMatch(/was refunded/i);
  });

  it('treats blank and whitespace-only shipping fields as absent', () => {
    // Postgres columns come back as '' as readily as null, and an order marked
    // shipped by hand with the tracking box left empty has exactly this shape.
    expect(canDeleteOrder({ ...cancelled, tracking_number: '', label_txn: null, label_url: undefined })).toBe(true);
    expect(canDeleteOrder({ ...cancelled, tracking_number: '   ' })).toBe(true);
    // ⚠️ `label_url` is the case that makes the trim load-bearing rather than
    // decorative. The other two fields get trimmed again on the way out, so a
    // blank() that skipped the trim would still come back falsy through them;
    // this branch returns a fixed string, so a whitespace-only column would
    // refuse a perfectly deletable order and nothing else would notice.
    expect(canDeleteOrder({ ...cancelled, label_url: '  ' })).toBe(true);
    expect(canDeleteOrder({ ...cancelled, label_txn: '\t' })).toBe(true);
  });

  it('⚠️ does not read a MISSING optional column as proof of no label', () => {
    // `label_txn` and `label_url` arrive with hand-applied migrations, so an
    // absent field means "unknown", not "no". `tracking_number` carries the
    // common case and nothing here may invent certainty from an undefined.
    expect(shippingRef({ ...cancelled })).toBeNull();
    expect(shippingRef({ ...cancelled, tracking_number: '123' })).toBe('123');
  });

  it('refuses an order that is not there at all', () => {
    expect(orderDeleteRefusal(null)).toBe('not_found');
    expect(orderDeleteRefusal(undefined)).toBe('not_found');
    expect(canDeleteOrder(null)).toBe(false);
  });

  it('a paid-but-cancelled order is still deletable', () => {
    // The ask was "cancelled orders", full stop. Paid is not a blocker — it is
    // a consequence, and the admin dialog names it (Reports counts every order
    // marked paid, cancelled or not) rather than the rule quietly refusing.
    expect(canDeleteOrder({ ...cancelled, payment_status: 'paid' })).toBe(true);
  });
});

describe('partitioning a batch', () => {
  // 🔑 These RUN the rule rather than grepping for it, and that distinction is
  // why this function exists. The first version of this code was a loop inside
  // the route with a test asserting `orderDeleteRefusal` appeared above the
  // delete — and a mutation to `if (false)` passed it while sending every
  // refused order into the deletable list. A text match cannot see a disabled
  // branch.
  const rows = new Map(Object.entries({
    a: { id: 'a', order_number: 'ORD-A', fulfillment_status: 'cancelled' },
    b: { id: 'b', order_number: 'ORD-B', fulfillment_status: 'unfulfilled' },
    c: { id: 'c', order_number: 'ORD-C', fulfillment_status: 'cancelled', tracking_number: '123' },
  }));

  it('🔴 keeps every refused order OUT of the deletable list', () => {
    const { deletable, refused } = partitionDeletable(['a', 'b', 'c'], rows);
    expect(deletable.map(o => o.id)).toEqual(['a']);
    expect(refused.map(r => r.reason)).toEqual(['not_cancelled', 'has_shipping']);
  });

  it('reports an id with no row behind it rather than dropping it', () => {
    // Both lists silently losing an id is "nothing happened and nothing said
    // so", which is the outcome this whole route is written against.
    const { deletable, refused } = partitionDeletable(['a', 'ghost'], rows);
    expect(deletable).toHaveLength(1);
    expect(refused).toEqual([expect.objectContaining({ id: 'ghost', reason: 'not_found' })]);
  });

  it('carries the order number and a readable message on each refusal', () => {
    const { refused } = partitionDeletable(['c'], rows);
    expect(refused[0].order_number).toBe('ORD-C');
    expect(refused[0].message).toContain('123');
  });

  it('refuses everything when nothing qualifies', () => {
    const { deletable, refused } = partitionDeletable(['b', 'c'], rows);
    expect(deletable).toEqual([]);
    expect(refused).toHaveLength(2);
  });
});

describe('what a refusal tells the admin', () => {
  it('names the order and the specific blocker', () => {
    expect(refusalMessage('not_cancelled', cancelled)).toContain('ORD-1');
    expect(refusalMessage('not_cancelled', cancelled)).toMatch(/cancel it first/i);
    const m = refusalMessage('has_shipping', { ...cancelled, tracking_number: '520726276105' });
    expect(m).toContain('520726276105');
  });

  it('never returns an empty message', () => {
    // It is shown after a button press, so vagueness just makes the admin press
    // it again — the shape `/api/blog/[slug]` and the product PATCH both fixed.
    for (const r of ['not_found', 'not_cancelled', 'has_shipping'] as const) {
      expect(refusalMessage(r, cancelled).length).toBeGreaterThan(20);
    }
  });
});

describe('the route enforces it, the button only offers it', () => {
  const ROUTE = noComments(readFileSync(join(process.cwd(), 'src/app/api/orders/route.ts'), 'utf8'));
  const PANEL = noComments(readFileSync(join(process.cwd(), 'src/app/admin/page.tsx'), 'utf8'));

  it('🔴 gates on the orders permission before touching the service client', () => {
    // These routes run with the service key and bypass RLS entirely. Also swept
    // for every admin route by inquiries.test.ts; asserted here because this is
    // the handler that destroys rows.
    const del = ROUTE.slice(ROUTE.indexOf('export async function DELETE'));
    expect(del).toContain("requirePerm(req, 'orders')");
    expect(del.indexOf("requirePerm(req, 'orders')")).toBeLessThan(del.indexOf('createServiceClient()'));
  });

  it('🔴 re-applies the rule server-side against the stored row', () => {
    // A request naming an order id is trivially shaped by hand, so hiding the
    // button is a hint and not a rule. What the route may delete is whatever
    // `partitionDeletable` hands back — the same function tested for real
    // above — and it must read the row from the database to decide.
    const del = ROUTE.slice(ROUTE.indexOf('export async function DELETE'));
    // ⚠️ Matched on the ARGUMENTS rather than the literal call text, rewritten
    // 2026-11-04 when the options argument was added. The old assertion was
    // `toContain('partitionDeletable(ids, found)')`, i.e. it pinned the
    // spelling — and went red against correct code the moment a third argument
    // appeared. The property is that the route decides from the rows it read.
    expect(del).toMatch(/partitionDeletable\(\s*ids,\s*found/);
    expect(del).toContain("from('orders').select('*')");
    expect(del).toContain('.in(\'id\', okIds)');
    // The ids deleted come from `deletable`, never from the request body.
    expect(del).toMatch(/const okIds = deletable\.map/);
    expect(del).not.toMatch(/delete\(\)\.in\('id', ids\)/);
  });

  // ⚠️ `select('*')` is not a style choice: `label_txn` and `label_url` arrive
  // with hand-applied migrations, and naming a column Postgres does not have
  // errors the WHOLE select — which here would refuse every delete on a
  // database one migration behind, with a message about a column.
  it('reads the row with select(*) so a missing optional column cannot break it', () => {
    const del = ROUTE.slice(ROUTE.indexOf('export async function DELETE'));
    expect(del).not.toMatch(/select\('[^*']*label_txn/);
  });

  it('🔴 frees the coupon redemption, and does it AFTER the order is gone', () => {
    // `coupon_redemptions` points at an order by `order_number` as plain text
    // with no foreign key, and `increment_discount_uses` has no counterpart —
    // so a bare delete leaves a redemption still consuming that customer's
    // one-per-account allowance and a use still counted against max_uses, both
    // invisible. Ordering matters the other way too: freeing the coupon first
    // and then failing to delete the order makes a one-per-account code usable
    // twice, which costs money. An orphaned redemption does not.
    const del = ROUTE.slice(ROUTE.indexOf('export async function DELETE'));
    expect(del).toContain("from('coupon_redemptions')");
    expect(del).toContain('uses_count');
    expect(del.indexOf("from('orders').delete()")).toBeLessThan(del.indexOf("from('coupon_redemptions')"));
    // Floored, or a count already corrected by hand goes negative and starts
    // handing out extra uses.
    expect(del).toMatch(/Math\.max\(0,/);
  });

  it('⚠️ never touches loyalty_points or stock', () => {
    // `loyalty_points.order_id` is `on delete set null`, so the ledger keeps
    // every row and no balance moves — which is the point. A cancelled order's
    // earn was already negated by a `reverse` row, and deleting the pair when
    // that reversal had FAILED (it is best-effort) would silently move a
    // customer's balance. Deleting an order must not be a way to adjust points.
    // Stock is the same argument: cancelling already released it, and releasing
    // again would invent inventory.
    const del = ROUTE.slice(ROUTE.indexOf('export async function DELETE'));
    expect(del).not.toContain('loyalty_points');
    expect(del).not.toContain('releaseStock');
    expect(del).not.toContain('release_stock');
  });

  it('caps how many rows one request may destroy', () => {
    expect(MAX_DELETE).toBeGreaterThan(0);
    expect(MAX_DELETE).toBeLessThanOrEqual(100);
    const del = ROUTE.slice(ROUTE.indexOf('export async function DELETE'));
    expect(del).toContain('MAX_DELETE');
  });

  it('refuses the whole request with a non-2xx when nothing is deletable', () => {
    // `aFetch` does not throw on a 4xx, so a 200 carrying `deleted: 0` would be
    // read as success and the panel would report a delete that never happened.
    const del = ROUTE.slice(ROUTE.indexOf('export async function DELETE'));
    expect(del).toMatch(/if \(!deletable\.length\)[\s\S]{0,400}status: 400/);
  });

  it('🔴 the panel offers Delete through the SAME rule, not its own', () => {
    // Two copies of "which orders are deletable" is the `trackingUrl()` failure
    // this codebase has already paid for once.
    //
    // ⚠️ Widened 2026-11-04 from the literal `canDeleteOrder(o)`, which the
    // options argument made false. It still forbids the panel deriving the
    // rule itself, which is the thing being pinned.
    expect(PANEL).toContain("from '@/lib/orderDelete'");
    expect(PANEL).toMatch(/canDeleteOrder\(o/);
    expect(PANEL).not.toMatch(/fulfillment_status === 'cancelled' && !o\.tracking_number/);
  });

  it('🔴 the route reads the confirmation off the BODY, strictly', () => {
    const del = ROUTE.slice(ROUTE.indexOf('export async function DELETE'));
    // `=== true`: this arrives as JSON, where the string "false" is truthy.
    expect(del).toMatch(/confirmShipping\s*=\s*body\?\.confirmShipping === true/);
    // And it must reach the rule. A flag that is read and then not threaded
    // leaves every labelled order refused while the UI insists it confirmed —
    // the "prop accepted and ignored" shape `etransferNotice` records.
    expect(del).toMatch(/partitionDeletable\([\s\S]{0,80}confirmShipping/);
  });

  it('checks the response instead of assuming it worked', () => {
    const fn = PANEL.slice(PANEL.indexOf('const deleteOrders ='), PANEL.indexOf('const unmarkPaid ='));
    expect(fn).toContain('res.ok');
    expect(fn).toContain('confirm(');
  });

  it('🔴 the panel only sends confirmShipping when a labelled row is in the batch', () => {
    const fn = PANEL.slice(PANEL.indexOf('const deleteOrders ='), PANEL.indexOf('const unmarkPaid ='));
    expect(fn.length, 'deleteOrders window not found').toBeGreaterThan(400);
    expect(fn.length, 'deleteOrders window ran past the function').toBeLessThan(4000);
    // Conditional on the batch, never unconditional — a flag every delete
    // carries is not an acknowledgement, and the server check it feeds becomes
    // decorative.
    expect(fn).toMatch(/shipped\.length \? \{ confirmShipping: true \}/);
    // The dialog names each labelled order rather than counting them: "3 of
    // these had labels" is not something the reader can check against the rows
    // in front of them.
    expect(fn).toMatch(/for \(const o of shipped\)/);
    expect(fn).toContain('labelRefundNote(o)');
  });
});
