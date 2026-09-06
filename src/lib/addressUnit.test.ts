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
    const cart = read('src/app/cart/page.tsx');
    // Non-greedy to the closing `/>`, NOT `[^>]*` — the onChange handler is an
    // arrow function, so a "not a >" match stops dead at the first `=>` and the
    // field reads as absent.
    const field = cart.match(/<FormField label="Apartment or unit number"[\s\S]*?\/>/)?.[0] ?? '';
    expect(field, 'the field should exist').not.toBe('');
    expect(field).not.toMatch(/\brequired\b/);
    expect(field).toMatch(/autoComplete="address-line2"/);
  });
});
