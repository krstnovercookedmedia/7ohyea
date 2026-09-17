// Marking an order shipped, and the ways it can happen without a parcel.
//
// Reported 2026-09-13: "tried to buy a label for quinton moulton's order and
// nothing happened, it's marked as fulfilled but no tracking or label download.
// This stuff isnt showing up in shippo either."
//
// 🔑 Buying a label CANNOT produce that combination. `shippoBuy` throws unless
// Shippo answers SUCCESS, and `clickshipBuy` throws on every failure path and
// only returns once it has a tracking number or a label URL — so a failed
// purchase is a 500 that writes nothing, and the order stays unfulfilled. The
// one path that writes `fulfilled` with no carrier, no tracking and no label is
// the manual "Mark as shipped" with the tracking box empty, and the modal put
// that button on screen as the only red control whenever no rates loaded.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const ADMIN = src('src/app/admin/page.tsx');
const SHIP_ROUTE = src('src/app/api/admin/shipping/route.ts');
const SHIPPING = src('src/lib/shipping.ts');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('hand-fulfilling an order', () => {
  it('🔴 an empty tracking number asks before it fulfils', () => {
    // The consequence is invisible from the button: the PATCH sends the
    // customer a "your order has shipped" email on the transition to fulfilled,
    // and with no tracking that email promises a number for a parcel with no
    // label at all.
    const fn = ADMIN.slice(ADMIN.indexOf('const submitFulfill = async'), ADMIN.indexOf('const submitFulfill = async') + 1400);
    const body = noComments(fn);
    expect(body).toMatch(/if \(!tn && !confirm\(/);
    // It must state what the click does NOT do, which is the half a misclick
    // gets wrong — and that the customer hears about it.
    expect(fn).toMatch(/does not buy a label/i);
    expect(fn).toMatch(/customer is emailed/i);
    // And the refusal has to be a real early return, not a logged warning.
    expect(body).toMatch(/\)\) return;/);
  });

  it('🔴 the guard sits BEFORE the write, not after it', () => {
    const fn = noComments(ADMIN.slice(ADMIN.indexOf('const submitFulfill = async'), ADMIN.indexOf('const submitFulfill = async') + 1400));
    expect(fn.indexOf('confirm(')).toBeLessThan(fn.indexOf('await patch('));
  });

  it('⚠️ the tracking box no longer calls itself "Optional"', () => {
    // "Optional" is true of the form and false of the parcel. It is what made an
    // empty box read as a fine thing to submit.
    const field = ADMIN.slice(ADMIN.indexOf('setTrackingNum(e.target.value)') - 200, ADMIN.indexOf('setTrackingNum(e.target.value)') + 200);
    expect(field).not.toMatch(/placeholder="Optional"/);
  });

  it('🔴 a rate list with nothing in it SAYS so', () => {
    // It rendered an empty column — no rows, no message — directly above a
    // manual form whose button is the only red control on the screen. An empty
    // list and a list nobody asked for look identical until one is named.
    const m = noComments(ADMIN);
    expect(m).toMatch(/shipRates\.length === 0 && !ratesError/);
    expect(ADMIN).toMatch(/No carrier rates came back, so there is no label to buy here/);
    // And it must point at the manual form being a different thing.
    expect(ADMIN).toMatch(/marks the order shipped\s*\n?\s*<em> without<\/em> buying anything/);
  });
});

describe('buying a label records it, or says it did not', () => {
  it('🔴 the fulfilment write is CHECKED', () => {
    // supabase-js returns `{ error }` rather than throwing — the shape this repo
    // keeps getting wrong. Unchecked, a failed write tells the admin the label
    // was bought while the order sits unfulfilled with no tracking, which looks
    // exactly like a purchase that never happened: so it gets bought twice.
    const buy = SHIP_ROUTE.slice(SHIP_ROUTE.indexOf("if (action === 'buy')"));
    expect(buy).toMatch(/const \{ error: fulfilErr \} = await sb\.from\('orders'\)\.update\(\{/);
    expect(buy).toMatch(/shipping\.label\.fulfil_unsaved/);
  });

  it('🔴 it never fails the request over it — the postage is already bought', () => {
    // Everything after this write still has to run: the txn that makes a refund
    // possible, the label URL, and the customer's shipped email.
    const buy = SHIP_ROUTE.slice(SHIP_ROUTE.indexOf("if (action === 'buy')"));
    const guard = buy.slice(buy.indexOf('if (fulfilErr) {'), buy.indexOf('if (fulfilErr) {') + 400);
    expect(guard).not.toMatch(/return NextResponse/);
    expect(buy).toMatch(/saved: !fulfilErr/);
  });

  it('🔴 the panel tells the admin NOT to buy again', () => {
    // The one outcome where the obvious next move is the wrong one.
    const fn = ADMIN.slice(ADMIN.indexOf('const buyRate = async'), ADMIN.indexOf('const q = query.trim()'));
    expect(fn).toMatch(/d\.saved === false/);
    expect(fn).toMatch(/Do not buy again/);
    // It must not reload and close over the top of that message.
    expect(fn.indexOf('d.saved === false')).toBeLessThan(fn.indexOf('await load();'));
  });

  it('🔑 both providers still THROW on failure, which is what makes the above true', () => {
    // If either one ever returned a result instead of throwing, a failed
    // purchase would start writing `fulfilled` with empty fields and the
    // diagnosis above stops holding. `clickshipBuy` additionally returns only
    // when it has a tracking number or a label URL.
    const shippoBuy = SHIPPING.slice(SHIPPING.indexOf('async function shippoBuy'), SHIPPING.indexOf('export type RefundState'));
    expect(shippoBuy).toMatch(/if \(!res\.ok \|\| d\.status !== 'SUCCESS'\) \{\s*throw new Error/);
    // ⚠️ To the function's own closing brace, NOT a fixed character budget.
    // This was `+ 9000` and it broke against correct code the moment a comment
    // was added inside the function — the target throw was pushed past the
    // slice and the test reported a still-present guard as missing. A magic
    // length measures prose as well as code, so it goes stale on an edit that
    // changes neither the behaviour it pins nor the code around it.
    const from = SHIPPING.indexOf('async function clickshipBuy');
    const clickshipBuy = SHIPPING.slice(from, SHIPPING.indexOf('\n}\n', from) + 2);
    expect(clickshipBuy).toMatch(/if \(tracking \|\| label\?\.url\) \{/);
    // The poll running out throws too — a booking that was accepted and never
    // produced a label must not come back as a quiet success.
    expect(clickshipBuy).toMatch(/ClickShip accepted the booking \(shipment/);
  });
});
