// The apartment / unit line has to survive the whole way to the label.
//
// 🔴 Why this gets its own test. `toAddress()` in the admin ship route once
// rebuilt the delivery address WITHOUT the phone. Checkout collected it,
// validated it, normalised it and stored it — and that one function dropped it,
// so every ClickShip booking failed with "bad or missing data" and the rate
// request had succeeded, so nothing on screen pointed at the missing field.
//
// A missing unit fails more quietly still, which is worse: the label prints,
// the courier reaches the building, and the parcel stops in the lobby. Nothing
// errors, nothing logs, and the first anyone hears is a customer asking where
// their order is.
//
// So these assert the field is carried at every hop rather than testing one
// function: form → order body → stored order → quote → label → the screens a
// human reads it off.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createOrderSchema, shippingRatesSchema } from './schemas';

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

describe('the schemas accept a unit', () => {
  it('keeps it on an order', () => {
    const parsed = createOrderSchema.safeParse({
      email: 'a@b.com',
      items: [{ id: 'x', qty: 1 }],
      address: { street: '123 Main St', unit: 'Apt 4', city: 'Vancouver', province: 'BC', postal: 'V6E 3P3' },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.address?.unit).toBe('Apt 4');
  });

  it('keeps it on a rate request', () => {
    const parsed = shippingRatesSchema.safeParse({
      address: { street: '123 Main St', unit: 'Unit B — buzz 204', city: 'Vancouver', province: 'BC', postal: 'V6E 3P3' },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.address?.unit).toBe('Unit B — buzz 204');
  });

  it('🔴 does not reject the shapes people actually type', () => {
    // There is no format for this field. Requiring one, or validating it at
    // all beyond a length cap, would reject real addresses at the last step of
    // a checkout — the most expensive place on the site to be wrong.
    for (const unit of ['Apt 4', '#12', 'Unit B, buzz 204', 'Suite 1100', 'basement', '4-B', '']) {
      const r = createOrderSchema.safeParse({
        email: 'a@b.com', items: [{ id: 'x', qty: 1 }],
        address: { street: '1 Main St', unit, city: 'V', province: 'BC', postal: 'V6E 3P3' },
      });
      expect(r.success, unit || '(blank)').toBe(true);
    }
  });
});

describe('it is carried at every hop', () => {
  it('checkout sends it with the order AND with the rate request', () => {
    // Both, not just the order. Every rate-vs-book asymmetry this integration
    // has produced — five of them — came from quoting one shipment shape and
    // booking a different one.
    const cart = read('src/app/cart/page.tsx');
    expect(cart.match(/unit: form\.unit/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('the quote passes it to the carrier as street2', () => {
    expect(read('src/lib/shipping.ts')).toMatch(/street2: String\(address\.unit/);
  });

  it('🔴 the admin ship route puts it on the LABEL', () => {
    // The hop that matters most, and the one that has silently dropped a field
    // before. Everything upstream can be perfect and the parcel still arrives
    // addressed to a building with no unit on it.
    expect(read('src/app/api/admin/shipping/route.ts')).toMatch(/street2: a\.unit/);
  });

  it('both carriers already had somewhere to put it', () => {
    // Shippo takes `street2`; ClickShip takes `address_line_2`. Neither needed
    // changing — the only thing ever missing was somebody collecting it.
    const shipping = read('src/lib/shipping.ts');
    expect(shipping).toMatch(/street2: a\.street2/);
    expect(shipping).toMatch(/address_line_2: a\.street2/);
  });

  it('every screen that shows an address shows it', () => {
    // A field nobody can see is a field nobody notices is wrong. The admin
    // order block is also what gets pasted into a carrier form by hand.
    expect(read('src/app/admin/page.tsx')).toMatch(/a\.unit,/);
    expect(read('src/app/account/orders/[id]/page.tsx')).toMatch(/addr\.unit/);
    expect(read('src/app/api/orders/route.ts')).toMatch(/body\.address\?\.unit/);
  });

  it('🔴 the admin block keeps it on its own LINE', () => {
    // Not appended to the street. That block is copied straight into a
    // carrier's form, and every one of them has a separate line 2 — pasting
    // "123 Main Street Apt 4" into line 1 is how an address gets rejected or
    // silently truncated at the carrier.
    const admin = read('src/app/admin/page.tsx');
    expect(admin).not.toMatch(/a\.street.{0,12}\+.{0,12}a\.unit/);
    expect(admin).toMatch(/a\.street,\s*a\.unit,/);
  });

  it('a saved address only overwrites the field when it has one', () => {
    // Older saved addresses predate this field. Blanking a unit the customer
    // just typed, because the address book has none, is the same slip the
    // phone prefill already documents.
    expect(read('src/app/cart/page.tsx')).toMatch(/addr\.unit \? \{ unit: addr\.unit \} : \{\}/);
  });

  it('is optional in the form, so a house can still check out', () => {
    expect(unitField(), 'the field should exist').not.toBe('');
    expect(unitField()).not.toMatch(/\brequired\b/);
    expect(unitField()).toMatch(/autoComplete="address-line2"/);
  });

  it('🔴 the label names DELIVERY INSTRUCTIONS, not just a unit number', () => {
    // Client, 2026-09-13. This is the only field on the form that reaches the
    // driver, and customers were writing "buzz 204" in Additional notes, which
    // goes nowhere near the label. Naming both jobs here is the fix, and it is
    // one half of a pair — the notes field's label says the opposite in as many
    // words, and `checkout.test.ts` has nothing to say about either.
    expect(unitField()).toMatch(/delivery instructions/i);
    const notes = formField('order-notes');
    expect(notes).toMatch(/will not be printed on the shipping label/i);
    // And the two must not both claim the label, which is what a half-applied
    // edit to either one leaves behind.
    expect(notes).not.toMatch(/label="[^"]*\bdelivery instructions\b/i);
  });

  it('🔴 the form cap MATCHES the length shipping.ts slices street2 to', () => {
    // Without a cap on the input, a long instruction is accepted, stored on the
    // order in full, shown to the admin in full — and silently cut on the label.
    // The customer, the screen and the parcel then disagree, and the parcel is
    // the only one that is wrong. The cap has to be visible at the one moment it
    // can still be worked around.
    const cap = Number(/maxLength=\{(\d+)\}/.exec(unitField())?.[1]);
    const slice = Number(/street2: String\(address\.unit \|\| ''\)\.slice\(0, (\d+)\)/
      .exec(read('src/lib/shipping.ts'))?.[1]);
    expect(Number.isFinite(cap)).toBe(true);
    expect(cap).toBe(slice);
    // The zod schema is the outer bound and must not be the tighter one, or the
    // order is rejected for a value the form invited.
    expect(read('src/lib/schemas.ts')).toMatch(new RegExp(`unit: shortText\\((\\d+)\\)`));
    const schemaCap = Number(/unit: shortText\((\d+)\)/.exec(read('src/lib/schemas.ts'))?.[1]);
    expect(schemaCap).toBeGreaterThanOrEqual(cap);
  });

  it('🔴 the cap is at most 30, because that is ClickShip’s limit', () => {
    // Owner via Kyle, 2026-09-17: "clickship doesn't allow any more and the
    // label won't print if someone puts more in there". This is the CARRIER's
    // ceiling, not a layout preference, so the test names the number rather
    // than only tying the two call sites together — they agreed at 80 too, and
    // agreeing is not the same as being right. The failure it prevents lands
    // after the money is taken: a bought label that will not print.
    //
    // ⚠️ This used to end "at the point the address can no longer be edited".
    // Since 2026-09-27 it CAN be — `shipAddressEdit.ts` corrects it in the Ship
    // modal before the label is bought, and carries this same cap, tied to the
    // same slice. That is a recovery, not a reason to relax this: the admin
    // only fixes what somebody noticed, and a silently truncated instruction is
    // exactly what nobody notices.
    const cap = Number(/maxLength=\{(\d+)\}/.exec(unitField())?.[1]);
    expect(cap).toBeLessThanOrEqual(30);
  });

  it('the hint says what the limit is, not just that it exists', () => {
    // A silent maxLength stops the typing dead with nothing on screen saying
    // why, which reads as the field being broken. Naming the number is what
    // makes a truncated instruction the customer's choice rather than a
    // surprise on the parcel.
    expect(unitField()).toMatch(/30 characters/i);
  });
});

/**
 * One `<FormField …/>` element, found by its `name`.
 *
 * ⚠️ Non-greedy to the closing `/>`, NOT `[^>]*` — the onChange handler is an
 * arrow function, so a "not a >" match stops dead at the first `=>` and the
 * field reads as absent. And it is keyed on `name`, not on the label: the
 * labels here are long English sentences the client rewords, and a matcher
 * anchored on one of those reports a copy change as a missing field.
 */
function formField(name: string): string {
  const cart = read('src/app/cart/page.tsx');
  for (const m of cart.matchAll(/<FormField[\s\S]*?\/>/g)) {
    if (m[0].includes(`name="${name}"`)) return m[0];
  }
  return '';
}
const unitField = () => formField('address-line2');
