// 🔴 "people still not getting tracking emails" (Kyle, 2026-09-22).
//
// The shipped email fired only on the transition to `fulfilled`, so the most
// ordinary sequence there is lost the tracking number completely: mark shipped
// with the box empty → the customer is emailed "your tracking number will
// follow shortly" → the number is added later → already fulfilled, so nothing
// is sent, ever. Nothing failed and nothing was logged.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { shouldSendShipped } from './shippedNotify';

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const src = (p: string) => strip(readFileSync(join(__dirname, p), 'utf8'));

const unfulfilled = { fulfillment_status: 'unfulfilled', tracking_number: null };

describe('shouldSendShipped', () => {
  it('sends on the first fulfilment, with or without a number', () => {
    // Unchanged behaviour — the email's own no-tracking wording is written for
    // the second case, so it is correct to send it.
    expect(shouldSendShipped(unfulfilled, { fulfillment_status: 'fulfilled', tracking_number: '1Z999' })).toBe(true);
    expect(shouldSendShipped(unfulfilled, { fulfillment_status: 'fulfilled', tracking_number: '' })).toBe(true);
    expect(shouldSendShipped(null, { fulfillment_status: 'fulfilled' })).toBe(true);
  });

  it('🔴 sends when the tracking number ARRIVES after fulfilment', () => {
    // The whole bug. The order is already fulfilled, the customer has had the
    // "one will follow" email, and this is the only moment that promise can be
    // kept.
    expect(shouldSendShipped(
      { fulfillment_status: 'fulfilled', tracking_number: '' },
      { fulfillment_status: 'fulfilled', tracking_number: '1Z999AA' },
    )).toBe(true);
    expect(shouldSendShipped(
      { fulfillment_status: 'fulfilled', tracking_number: null },
      { fulfillment_status: 'fulfilled', tracking_number: '  1Z999AA  ' },
    )).toBe(true);
  });

  it('sends when a wrong number is corrected', () => {
    // They are holding a number that tracks somebody else's parcel, or nothing.
    expect(shouldSendShipped(
      { fulfillment_status: 'fulfilled', tracking_number: '1Z111' },
      { fulfillment_status: 'fulfilled', tracking_number: '1Z222' },
    )).toBe(true);
  });

  it('🔴 does NOT re-send when the same number is restated', () => {
    // The property the original transition gate existed for, and it has to
    // survive: buying a label fulfils the order and emails from the shipping
    // route, so any later PATCH echoing the same row must stay silent.
    expect(shouldSendShipped(
      { fulfillment_status: 'fulfilled', tracking_number: '1Z999' },
      { fulfillment_status: 'fulfilled', tracking_number: '1Z999' },
    )).toBe(false);
    // ⚠️ And a cosmetic edit is not news. Whitespace or case alone must not
    // mail somebody a second time.
    expect(shouldSendShipped(
      { fulfillment_status: 'fulfilled', tracking_number: '1z999' },
      { fulfillment_status: 'fulfilled', tracking_number: ' 1Z999 ' },
    )).toBe(false);
  });

  it('does not send when the number is cleared, or the order is not fulfilled', () => {
    // Nothing to tell them.
    expect(shouldSendShipped(
      { fulfillment_status: 'fulfilled', tracking_number: '1Z999' },
      { fulfillment_status: 'fulfilled', tracking_number: '' },
    )).toBe(false);
    // Un-fulfilling is not a shipment.
    expect(shouldSendShipped(
      { fulfillment_status: 'fulfilled', tracking_number: '1Z999' },
      { fulfillment_status: 'unfulfilled', tracking_number: '1Z999' },
    )).toBe(false);
    expect(shouldSendShipped(unfulfilled, { fulfillment_status: 'cancelled' })).toBe(false);
  });

  it('⚠️ stays import-free', () => {
    expect(src('./shippedNotify.ts')).not.toMatch(/^\s*import\s/m);
  });
});

describe('the orders PATCH uses it', () => {
  const route = src('../app/api/orders/route.ts');

  it('🔴 decides with shouldSendShipped, not with the transition test', () => {
    expect(route).toMatch(/shouldSendShipped\(/);
    // The old gate, pinned as ABSENT: comparing prev.fulfillment_status against
    // 'fulfilled' to decide the send is precisely what dropped the number.
    expect(route).not.toMatch(/fulfillment_status\s*!==\s*'fulfilled'\s*\)\s*\{\s*await sendShippedEmail/);
  });

  it('🔴 reads tracking_number onto the prev row', () => {
    // Without it `prev.tracking_number` is always undefined, so "the number
    // arrived" can never be detected and the fix is inert — and nothing else
    // in the suite would notice.
    const sel = /\.select\('payment_status,fulfillment_status,items,tracking_number'\)/;
    expect(route).toMatch(sel);
  });

  it('🔴 checks the send RESULT and reports a failure', () => {
    // sendEmail returns false rather than throwing. This call site ignored it,
    // while the buy-label path reported the same failure — one of the two
    // paths being observable is how this stayed unevidenced.
    // ⚠️ Anchored on the ASSIGNMENT, not on the call. Slicing from
    // `sendShippedEmail(o)` starts *after* `const emailed = await `, so the
    // first version could never see the thing it was checking for — it failed
    // against correct code. The same trap `shippedEmail.test.ts` already
    // records: `const emailed = false && await sendShippedEmail(…)` keeps the
    // call text intact, so the assignment is what has to be read.
    const at = route.indexOf('const emailed');
    expect(at).toBeGreaterThan(-1);
    expect(route.slice(at, at + 60)).toMatch(/const emailed\s*=\s*await sendShippedEmail\(o\)/);
    expect(route.slice(at, at + 700)).toMatch(/if \(!emailed\)/);
    expect(route.slice(at, at + 700)).toMatch(/shipping\.shipped\.email_unsent/);
  });

  it('⚠️ a failing payment email cannot take the shipped one with it', () => {
    // They shared one bare `catch {}`, so a throw while sending the
    // payment-received notice skipped the shipped email entirely.
    //
    // ⚠️ REWRITTEN in the change that moved the payment-received send into
    // `applyPaidOrder` — this used to require both sends in this file with a
    // `catch {}` between them, i.e. it pinned the MECHANISM. The property is
    // unchanged and is now stronger: the paid work is behind its own call
    // which swallows its own failures, and the shipped send has its own catch.
    const paid = route.indexOf('applyPaidOrder(');
    const shipped = route.indexOf('shouldSendShipped(');
    expect(paid, 'the PATCH no longer routes the paid transition').toBeGreaterThan(-1);
    expect(shipped).toBeGreaterThan(paid);
    // The shipped send is wrapped on its own, so nothing above can skip it.
    expect(route.slice(shipped)).toMatch(/catch\s*\(e\)\s*\{/);
    // And `applyPaidOrder` swallows its own failures, so it cannot escape into
    // this handler and skip the shipped email.
    // ⚠️ Asserted on CODE, never on a comment — a stripper removes the comment
    // and the check then passes against a deleted guard.
    const paidSrc = readFileSync(
      join(process.cwd(), 'src/lib/orderPaid.ts'), 'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(paidSrc).toMatch(/reportError\('loyalty\.award'/);
    // Each of the three steps is wrapped on its own.
    expect((paidSrc.match(/catch/g) || []).length).toBeGreaterThanOrEqual(3);
  });
});

describe('the admin can add a number after fulfilment', () => {
  const admin = src('../app/admin/page.tsx');

  it('🔴 renders an editor, because the Ship button is gone by then', () => {
    // `openFulfill` is offered only while fulfillment_status is 'unfulfilled',
    // so without this there is no screen anywhere that can fill the number in.
    expect(admin).toMatch(/function TrackingEditor\(/);
    expect(admin).toMatch(/<TrackingEditor\b/);
  });

  it('🔴 saves fulfillment_status alongside the number', () => {
    // A PATCH carrying only tracking_number stores it and emails nobody,
    // because shouldSendShipped reads the status off the request.
    const at = admin.indexOf('onSaveTracking={');
    expect(at).toBeGreaterThan(-1);
    const body = admin.slice(at, at + 600);
    expect(body).toMatch(/fulfillment_status:\s*'fulfilled'/);
    expect(body).toMatch(/tracking_number:\s*tn/);
  });

  it('🔴 the shipment block renders for a fulfilled order with nothing on it', () => {
    // That state — marked shipped by hand, box empty — is the one that needs
    // the control, and it used to render no block at all.
    expect(admin).not.toMatch(/fulfillment_status === 'fulfilled' && \(o\.tracking_number \|\| o\.carrier\)/);
  });
});
