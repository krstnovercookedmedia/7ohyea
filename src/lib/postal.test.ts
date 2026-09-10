import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { isCanadianPostal, normalizePostal, formatPostal } from './postal';

const read = (...p: string[]) => readFileSync(join(__dirname, '..', ...p), 'utf8');
/** Comments first — the files below describe the bug in prose right beside it. */
const strip = (s: string) =>
  s.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

// This gate decides whether a carrier API gets called at all, so both directions
// cost something: too loose and half-typed codes flood error_log with rows that
// look like a Shippo misconfiguration; too strict and a real customer silently
// gets the flat rate instead of live shipping.

describe('isCanadianPostal', () => {
  it('accepts a code with and without a separator', () => {
    for (const v of ['V9T 5V3', 'V9T5V3', 'v9t5v3', 'L2H-2M9', ' V9T 5V3 ']) {
      expect(isCanadianPostal(v), v).toBe(true);
    }
  });

  it('rejects the half-typed codes that caused the noise', () => {
    // 'L2H 2M' is six characters, which is why the old `length < 6` check let it
    // through — and both carriers then rejected it.
    for (const v of ['L2H 2M', 'L2H2M', 'L2H', 'L2H 2M99', 'L2H299', 'V94HB5']) {
      expect(isCanadianPostal(v), v).toBe(false);
    }
  });

  it('rejects a US ZIP, which is the likeliest wrong-country entry', () => {
    expect(isCanadianPostal('90210')).toBe(false);
    expect(isCanadianPostal('90210-1234')).toBe(false);
  });

  it('rejects empty and non-string values without throwing', () => {
    for (const v of ['', '   ', null, undefined, 123456, {}, []]) {
      expect(isCanadianPostal(v as unknown)).toBe(false);
    }
  });

  it('does not reject letters the post office avoids but carriers still validate', () => {
    // D/F/I/O/Q/U never appear in real codes, but refusing them here would turn a
    // typo into "no live rates" with no explanation. The carrier says so properly.
    expect(isCanadianPostal('D1D 1D1')).toBe(true);
  });
});

describe('normalizePostal', () => {
  it('uppercases and strips separators', () => {
    expect(normalizePostal(' v9t 5v3 ')).toBe('V9T5V3');
    expect(normalizePostal('l2h-2m9')).toBe('L2H2M9');
  });
});

describe('formatPostal', () => {
  it('renders one address one way, whatever was typed', () => {
    // This is the value stored on the order, so it is what the admin screen,
    // the order email and the carrier label all read.
    for (const v of ['v9t5v3', 'V9T 5V3', ' v9t-5v3 ', 'V9T5V3']) {
      expect(formatPostal(v), v).toBe('V9T 5V3');
    }
  });

  it('🔴 leaves an incomplete code alone rather than inventing a shape', () => {
    // The caller has already refused these. Padding "V9T" into something that
    // looks like a postal code would make the rejection message argue with the
    // value printed beside it.
    expect(formatPostal('V9T')).toBe('V9T');
    expect(formatPostal(' 90210 ')).toBe('90210');
    expect(formatPostal('')).toBe('');
  });

  it('a formatted code still passes the gate that produced it', () => {
    // Round trip: the route formats and then validates, so a formatter that
    // emitted anything isCanadianPostal rejects would refuse every order.
    expect(isCanadianPostal(formatPostal('v9t5v3'))).toBe(true);
  });
});

// 🔴 The three-character autofill gate. Client, 2026-09-10: on Wix "sometimes
// people will use autofill at checkout and it will only fill in the first 3
// digits of a postal code and wix will allow the order to go through". Three
// characters is the forward sortation area — thousands of addresses — so the
// parcel cannot be labelled and the order stalls after it has been paid for.
//
// Nothing downstream refuses it on its own: validateShipping() falls back to
// the flat rate for any address it cannot quote, so an incomplete code looks
// like an ordinary order. These assertions are static because the check lives
// in a route that needs Supabase to run.
describe('a complete postal code is required to place an order', () => {
  const ORDERS = strip(read('app', 'api', 'orders', 'route.ts'));
  const CART = strip(read('app', 'cart', 'page.tsx'));
  const ACCOUNT = strip(read('app', 'account', 'page.tsx'));

  it('🔴 the order route refuses one that is not complete', () => {
    // The authoritative layer. A stale client, a replayed request, or autofill
    // in a browser we have not seen all arrive here.
    expect(ORDERS).toMatch(/isCanadianPostal/);
    expect(ORDERS).toMatch(/if \(!isCanadianPostal\(postal\)\)/);
  });

  it('🔴 it refuses BEFORE the order is written', () => {
    // After the insert it is not a validation, it is a support ticket: stock
    // reserved, an order number issued and a customer sent to pay.
    expect(ORDERS.indexOf('isCanadianPostal')).toBeLessThan(ORDERS.indexOf(".from('orders').insert"));
  });

  it('stores the normalised code, so one address renders one way', () => {
    expect(ORDERS).toMatch(/address: \{ \.\.\.body\.address, phone, postal \}/);
  });

  it('the cart says so before the customer presses Place order', () => {
    // Server-only would mean discovering it at the till, after the address,
    // the payment method and the review step.
    expect(CART).toMatch(/isCanadianPostal\(form\.postal\)/);
  });

  it('🔴 the cart distinguishes empty from incomplete', () => {
    // "Please enter your postal code" on a box containing "V9T" reads as the
    // page not seeing what is plainly typed in it, so the customer retypes the
    // same three characters. The second message has to name the shape.
    const at = CART.indexOf('isCanadianPostal(form.postal)');
    expect(at).toBeGreaterThan(-1);
    expect(CART.slice(at, at + 200)).toMatch(/full postal code/i);
    expect(CART).toMatch(/if \(!form\.postal\.trim\(\)\)/);
  });

  it('the saved-address form refuses it too', () => {
    // A saved address feeds straight into checkout, so allowing it here just
    // moves the rejection to the till and blames an address already in use.
    expect(ACCOUNT).toMatch(/isCanadianPostal\(form\.postal\)/);
  });

  it('⚠️ the shared address schema stays permissive', () => {
    // NOT tightened in zod, and that is deliberate: the same `address` shape
    // validates /api/shipping-rates, which fires on every keystroke of the
    // postal field. Rejecting there would refuse a quote for everyone
    // mid-typing — the same reason `phone` is optional in the schema and
    // required on the order.
    const SCHEMAS = strip(read('lib', 'schemas.ts'));
    expect(SCHEMAS).toMatch(/postal: shortText\(12\)\.optional\(\)/);
    expect(SCHEMAS).not.toMatch(/isCanadianPostal/);
  });
});
