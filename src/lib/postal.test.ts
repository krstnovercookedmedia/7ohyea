import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { isCanadianPostal, normalizePostal, formatPostal, provinceForPostal, provinceMismatch } from './postal';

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

// ── Province vs postal code ─────────────────────────────────────────────────
// 🔴 The province sets the TAX RATE and the checkout form pre-selects BC, so an
// Alberta customer who never opens the dropdown pays 12% instead of 5% — PST
// collected from someone who does not owe it.
//
// ⚠️ Zero live orders have ever done this (checked against the `orders` table
// 2026-09-17). This is a guard on a hazard, not a repair — which is exactly why
// the pre-selected BC was KEPT rather than removed: dropping it would add a
// required step to checkout on the ~99% phone path to prevent something that
// has not happened, while this costs nothing to anyone who fills the form in.

describe('provinceForPostal', () => {
  it('places a code by its first letter', () => {
    const cases: [string, string][] = [
      ['V9T 5V3', 'BC'], ['T5G 2L7', 'AB'], ['M4P 1P9', 'ON'], ['K7L 1L2', 'ON'],
      ['H1W 0B2', 'QC'], ['J4P 0A3', 'QC'], ['B2H 1X3', 'NS'], ['A1A 1A1', 'NL'],
      ['C1A 1A1', 'PE'], ['E1A 1A1', 'NB'], ['R0K 0N0', 'MB'], ['S7K 1A1', 'SK'],
      ['Y1A 5G5', 'YT'],
    ];
    for (const [postal, prov] of cases) expect(provinceForPostal(postal), postal).toBe(prov);
  });

  it('is case- and separator-insensitive, like the rest of this file', () => {
    // Real values off the live log: `b2h1x3`, `K7L 1l2`, `T6X2V7`.
    expect(provinceForPostal('b2h1x3')).toBe('NS');
    expect(provinceForPostal('K7L 1l2')).toBe('ON');
    expect(provinceForPostal('T6X2V7')).toBe('AB');
  });

  it('⚠️ has NO opinion about X, which is two provinces', () => {
    // X covers NT and NU. A code that maps to two places cannot contradict
    // either of them, so it must not be guessed at.
    expect(provinceForPostal('X1A 1A1')).toBeNull();
  });

  it('says nothing about an incomplete or junk code', () => {
    for (const v of ['V9T', '', 'nonsense', 'V9T 5V', null, undefined, 12345]) {
      expect(provinceForPostal(v as unknown), String(v)).toBeNull();
    }
  });
});

describe('provinceMismatch', () => {
  it('names the province the postal code really belongs to', () => {
    expect(provinceMismatch('BC', 'T5G 2L7')).toBe('AB');
    expect(provinceMismatch('BC', 'M4P 1P9')).toBe('ON');
  });

  it('is silent when they agree', () => {
    expect(provinceMismatch('BC', 'V9T 5V3')).toBeNull();
    expect(provinceMismatch('bc', 'v9t5v3')).toBeNull();
    expect(provinceMismatch(' ON ', 'K7L 1L2')).toBeNull();
  });

  it('🔴 is silent when the postal code cannot be read', () => {
    // The incomplete-postal rule owns that case and reports it against the
    // postal field. Raising a second, vaguer complaint on top would send the
    // customer to look at the province — the field they got right.
    expect(provinceMismatch('BC', 'V9T')).toBeNull();
    expect(provinceMismatch('BC', '')).toBeNull();
    // ⚠️ The province here must NOT be BC. Both cases above passed against a
    // mutant that fell back to `provinceForPostal(postal) ?? 'BC'` — because a
    // BC form value equals the invented answer, so neither could tell the two
    // apart. An Ontario customer mid-typing is what that mutant actually
    // breaks: they would be told their own address "is in BC".
    expect(provinceMismatch('ON', 'K7L')).toBeNull();
    expect(provinceMismatch('AB', '')).toBeNull();
  });

  it('is silent when no province was given at all', () => {
    // Empty is the "required field" rule's job, not this one's.
    expect(provinceMismatch('', 'T5G 2L7')).toBeNull();
    expect(provinceMismatch(null, 'T5G 2L7')).toBeNull();
  });
});

describe('the province rule is enforced where it decides', () => {
  const ROUTE = strip(read('app', 'api', 'orders', 'route.ts'));
  const CART2 = strip(read('app', 'cart', 'page.tsx'));
  const ACCOUNT2 = strip(read('app', 'account', 'page.tsx'));

  it('🔴 the route refuses BEFORE the order is written', () => {
    const at = ROUTE.indexOf('provinceMismatch(');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(ROUTE.indexOf(".from('orders').insert"));
  });

  it('🔴 it is checked AFTER the postal rule, not before', () => {
    // An incomplete code cannot name a province, so this must never be the
    // message a customer sees first.
    expect(ROUTE.indexOf('provinceMismatch(')).toBeGreaterThan(ROUTE.indexOf('isCanadianPostal(postal)'));
  });

  it('the cart reports it on the PROVINCE field, which is the one to change', () => {
    expect(CART2).toMatch(/e\.province\s*=/);
    expect(CART2).toMatch(/provinceMismatch\(form\.province, form\.postal\)/);
  });

  it('🔴 the province select actually RENDERS its error', () => {
    // It had none at all: an error could be set and never drawn, so pressing
    // Place order would appear to do nothing. Same failure shape as the
    // dangling aria-describedby FormField's own tests exist for.
    expect(CART2).toMatch(/errors\.province &&/);
    expect(CART2).toMatch(/aria-describedby=\{errors\.province \? 'province-msg' : undefined\}/);
    expect(CART2).toMatch(/id="province-msg"/);
  });

  it('the saved-address form refuses it too', () => {
    expect(ACCOUNT2).toMatch(/provinceMismatch\(form\.province, form\.postal\)/);
  });

  it('⚠️ the shared address schema stays permissive here as well', () => {
    // Same reason as the postal code: /api/shipping-rates validates the same
    // shape on every keystroke, and a customer who has typed their postal code
    // but not yet changed the province must still get a quote.
    const SCHEMAS = strip(read('lib', 'schemas.ts'));
    expect(SCHEMAS).not.toMatch(/provinceMismatch/);
  });
});
