import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { billingContactFor, splitName, verifyAmount, type BillingSource } from './squareBilling';
import { squarePaySchema } from './schemas';

const form = readFileSync(new URL('../components/SquareCardForm.tsx', import.meta.url), 'utf8');
const cart = readFileSync(new URL('../app/cart/page.tsx', import.meta.url), 'utf8');
const payment = readFileSync(new URL('./squarePayment.ts', import.meta.url), 'utf8');
const route = readFileSync(new URL('../app/api/square/pay/route.ts', import.meta.url), 'utf8');

/**
 * ⚠️ Comments are stripped before every check, for the ELEVENTH time in this
 * repo. These files carry more prose about verification than code, and every
 * pattern below appears in a paragraph explaining it — so a raw-source match
 * passes happily against a mutant that deleted the call and left the comment.
 */
function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const formCode = noComments(form);
const cartCode = noComments(cart);
const paymentCode = noComments(payment);
const routeCode = noComments(route);

/** A function body, stopping at the next top-level declaration. */
function slice(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  expect(a, `anchor not found: ${from}`).toBeGreaterThan(-1);
  const b = src.indexOf(to, a + from.length);
  expect(b, `end anchor not found: ${to}`).toBeGreaterThan(a);
  return src.slice(a, b);
}

const base: BillingSource = {
  name: 'Jack Dorsey',
  email: 'jack@example.com',
  phone: '250-555-0134',
  address: '123 Main St',
  unit: 'Apt 4',
  city: 'Nanaimo',
  province: 'BC',
  postal: 'V9T 5V3',
};

describe('splitName', () => {
  it('takes the LAST word as the family name', () => {
    // "Mary Jane Watson" is far more often a two-part given name than a
    // two-part surname. Taking the FIRST word would file her as Mary / Jane
    // Watson, which matches less often.
    expect(splitName('Mary Jane Watson')).toEqual({ givenName: 'Mary Jane', familyName: 'Watson' });
    expect(splitName('Jack Dorsey')).toEqual({ givenName: 'Jack', familyName: 'Dorsey' });
  });

  it('a single name is the GIVEN name, never the family one', () => {
    // Square's docs single out givenName as the field that matters, so a
    // mononym belongs there.
    expect(splitName('Cher')).toEqual({ givenName: 'Cher' });
  });

  it('survives empty and whitespace-only input', () => {
    expect(splitName('')).toEqual({});
    expect(splitName('   ')).toEqual({});
    expect(splitName('  Jack   Dorsey  ')).toEqual({ givenName: 'Jack', familyName: 'Dorsey' });
  });
});

describe('verifyAmount', () => {
  it('🔴 is a DECIMAL STRING, not cents', () => {
    // verifyBuyer takes "143.53" while the Payments API one call later takes
    // 14353. Passing cents asks the issuer to verify a purchase a hundred
    // times larger than the real one.
    expect(verifyAmount(143.53)).toBe('143.53');
    expect(verifyAmount(143.5)).toBe('143.50');
    expect(verifyAmount(143)).toBe('143.00');
  });

  it('always two decimal places', () => {
    // "143" and "143.5" both look valid and neither is what was charged.
    expect(verifyAmount(0.5)).toBe('0.50');
    expect(verifyAmount(1000)).toBe('1000.00');
  });

  it('refuses nonsense rather than emitting NaN', () => {
    // 'NaN' in the amount is a verification that can only fail, and the
    // failure names nothing.
    expect(verifyAmount(Number.NaN)).toBe('0.00');
    expect(verifyAmount(-5)).toBe('0.00');
    expect(verifyAmount(Number.POSITIVE_INFINITY)).toBe('0.00');
  });
});

describe('billingContactFor', () => {
  it('fills every field checkout collects', () => {
    const c = billingContactFor(base);
    expect(c.givenName).toBe('Jack');
    expect(c.familyName).toBe('Dorsey');
    expect(c.addressLines).toEqual(['123 Main St', 'Apt 4']);
    expect(c.city).toBe('Nanaimo');
    expect(c.state).toBe('BC');
    expect(c.postalCode).toBe('V9T 5V3');
    expect(c.email).toBe('jack@example.com');
    expect(c.phone).toBe('250-555-0134');
  });

  it('🔴 sends the 2-letter country code, not the country name', () => {
    // Square matches on the ISO code; "Canada" simply fails to match. Same
    // class of fault as SHIP_FROM_COUNTRY reading "Canada" and costing a day
    // of refused ClickShip bookings.
    expect(billingContactFor(base).countryCode).toBe('CA');
  });

  it('🔴 OMITS empty fields rather than sending an empty string', () => {
    // An empty string is a value Square tries to match and fails on; an
    // absent field is simply not checked. So a blank unit line would
    // actively LOWER the verification rate rather than leaving it alone.
    const c = billingContactFor({ ...base, unit: '', phone: '', city: '   ' });
    expect(c.addressLines).toEqual(['123 Main St']);
    expect('phone' in c).toBe(false);
    expect('city' in c).toBe(false);
  });

  it('an entirely empty form still yields a usable object', () => {
    // Verification is best-effort; a bare contact must not throw on the one
    // path that is already handling a customer mid-purchase.
    const c = billingContactFor({
      name: '', email: '', phone: '', address: '', unit: '', city: '', province: '', postal: '',
    });
    expect(c).toEqual({ countryCode: 'CA' });
  });
});

describe('the component actually calls verifyBuyer', () => {
  it('🔴 calls payments.verifyBuyer with intent CHARGE', () => {
    // The whole feature. Without this call no verification token is ever
    // minted and the liability shift silently never happens.
    expect(formCode).toMatch(/payments\.verifyBuyer\(/);
    expect(formCode).toMatch(/intent: 'CHARGE'/);
  });

  it('🔴 reaches verifyBuyer through the SAME payments instance that made the card', () => {
    // verifyBuyer lives on `payments`, not on the card, and runs at submit
    // time — long after the effect returned. A second sdk.payments() call
    // would be a different instance from the one that tokenized the card.
    expect(formCode).toMatch(/paymentsRef\.current = payments/);
    expect(formCode).toMatch(/paymentsRef\.current,/);
  });

  it('clears the payments instance on unmount, like the card', () => {
    // Switching payment method away and back remounts; a stale instance
    // belongs to iframes that have been destroyed.
    expect(formCode).toMatch(/paymentsRef\.current = null/);
  });

  it('🔴 a null result is NOT reported as an error', () => {
    // Square returns nothing when it judged no challenge was needed, which
    // is the ordinary outcome for most Canadian cards. Reporting that fills
    // the log with the healthy case until nobody reads it.
    const body = slice(formCode, 'async function runVerify', '\nexport default');
    expect(body).toMatch(/res\?\.token \?\? null/);
    expect(body).toMatch(/verifyError: null/);
  });

  it('🔴 a verification failure does NOT block the charge', () => {
    // Canada does not mandate SCA. Refusing to charge without a token would
    // decline almost every honest customer to guard against a rare
    // fraudulent one. Every exit returns a value; none throws.
    const body = slice(formCode, 'async function runVerify', '\nexport default');
    expect(body).not.toMatch(/throw /);
    expect((body.match(/return \{/g) || []).length).toBeGreaterThanOrEqual(3);
  });

  it('🔴 missing verification details are REPORTED, not shrugged at', () => {
    // A parent that stops passing them switches the feature off with nothing
    // failing anywhere — the "prop accepted and ignored" trap, on the one
    // path where the cost is a chargeback nobody can trace back to it.
    const body = slice(formCode, 'async function runVerify', '\nexport default');
    expect(body).toMatch(/verification-details-missing/);
  });
});

describe('the cart supplies what verification needs', () => {
  it('🔴 passes amount, currency and billing contact to tokenize', () => {
    // The mutation this exists for: tokenize() called bare. The component
    // would then report `verification-details-missing` for ever and the
    // liability shift would never apply, with nothing on any screen saying so.
    expect(cartCode).toMatch(/tokenize\(\{/);
    expect(cartCode).toMatch(/amount: verifyAmount\(total\)/);
    expect(cartCode).toMatch(/currencyCode: 'CAD'/);
    expect(cartCode).toMatch(/billingContact: billingContactFor\(form\)/);
  });

  it('🔴 sends the verification token on to the pay route', () => {
    // Minted and then dropped is the same as never minted.
    expect(cartCode).toMatch(/verificationToken: tok\?\.verificationToken/);
  });

  it('🔴 sends undefined rather than null when there is no token', () => {
    // JSON.stringify drops an undefined key; `null` would fail the schema and
    // 400 the majority of honest card payments, which are exactly the ones
    // Square decided needed no challenge.
    expect(cartCode).toMatch(/verificationToken: tok\?\.verificationToken \|\| undefined/);
  });

  it('reports a verification failure without showing it to the customer', () => {
    // The charge still goes through, so this row is the only trace that the
    // protection did not apply.
    expect(cartCode).toMatch(/reportCardSkip\(`verify: \$\{tok\.verifyError\}`/);
  });
});

describe('the server passes it to Square correctly', () => {
  it('🔴 the body field is snake_case verification_token', () => {
    // Square's server SDK spells the property `verificationToken` and
    // serialises it to `verification_token`. The camelCase form is what a
    // reader half-remembers, and Square would IGNORE it: the request
    // succeeds, the card is charged, and the liability shift silently never
    // happens. Confirmed against the published serializer.
    expect(paymentCode).toMatch(/body\.verification_token = input\.verificationToken/);
    expect(paymentCode).not.toMatch(/body\.verificationToken\s*=/);
  });

  it('🔴 is omitted entirely when absent, never sent empty', () => {
    // Square validates the field when present. An empty string is a token
    // that can only fail verification.
    expect(paymentCode).toMatch(/if \(input\.verificationToken\) body\.verification_token/);
  });

  it('the route threads it from the body to the charge', () => {
    // Destructured and never used is the silent half of this: the field
    // would simply read undefined for ever.
    expect(routeCode).toMatch(/verificationToken\s*\}\s*=\s*parsed\.data/);
    const charge = slice(routeCode, 'createSquarePayment({', '});');
    expect(charge).toMatch(/verificationToken,/);
  });

  it('🔴 the amount is still read from the ORDER, never the body', () => {
    // Unchanged by this work and worth re-pinning beside it: a verification
    // token is safe to take from the request because Square mints and checks
    // it, and a forged one buys nothing. The amount is the opposite.
    expect(Object.keys(squarePaySchema.shape)).not.toContain('amount');
    expect(Object.keys(squarePaySchema.shape)).not.toContain('amountCents');
  });
});

describe('the schema', () => {
  it('🔴 accepts a request with NO verification token', () => {
    // The ordinary case. Requiring it would 400 most honest card payments.
    const ok = squarePaySchema.safeParse({
      orderNumber: 'ORD-ABCD1234',
      sourceId: 'cnon:card-nonce-ok',
      idempotencyKey: 'abcdefgh-1234-5678',
    });
    expect(ok.success).toBe(true);
  });

  it('accepts one when present', () => {
    const ok = squarePaySchema.safeParse({
      orderNumber: 'ORD-ABCD1234',
      sourceId: 'cnon:card-nonce-ok',
      idempotencyKey: 'abcdefgh-1234-5678',
      verificationToken: 'verf:abc123',
    });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.verificationToken).toBe('verf:abc123');
  });

  it('refuses an empty-string token rather than passing it through', () => {
    // An empty token is one that can only fail at Square, and it would reach
    // them as a real value rather than an absent field.
    const bad = squarePaySchema.safeParse({
      orderNumber: 'ORD-ABCD1234',
      sourceId: 'cnon:card-nonce-ok',
      idempotencyKey: 'abcdefgh-1234-5678',
      verificationToken: '',
    });
    expect(bad.success).toBe(false);
  });
});

describe('squareBilling stays import-free', () => {
  it('🔴 pulls in nothing', () => {
    // The cart is a client component and reads this. Same rule as
    // shippingRates.ts / fx.ts / packStock.ts.
    const src = readFileSync(new URL('./squareBilling.ts', import.meta.url), 'utf8');
    expect(noComments(src)).not.toMatch(/^\s*import\s/m);
  });
});
