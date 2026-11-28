import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addressKey, priorUsesAtAddress, couponAddressRefusal } from './couponAddress';
import { bfWelcomeBlock } from './bfWelcome';

// Owner, 2026-11-28: a code limited to one use per person is also limited to
// one use per SHIPPING ADDRESS, so a second account or a second email cannot
// buy it again for the same door.

const home = { street: '3206 Arrowsmith Road', unit: '', postal: 'V9T 5V3' };

describe('addressKey — what counts as the same address', () => {
  it('ignores case, spacing, punctuation and the postal separator', () => {
    expect(addressKey({ street: '3206 arrowsmith rd.', postal: 'v9t5v3' })).toBe(addressKey(home));
    expect(addressKey({ street: '  3206   ARROWSMITH  Road ', postal: 'V9T-5V3' })).toBe(addressKey(home));
  });

  it('treats common street words and their abbreviations alike', () => {
    expect(addressKey({ street: '12 Main Street North', postal: 'V9T5V3' }))
      .toBe(addressKey({ street: '12 main st n', postal: 'V9T 5V3' }));
  });

  it('treats "Apt 4", "#4" and "Unit 4" as one unit, and different units as different homes', () => {
    const a = addressKey({ ...home, unit: 'Apt 4' });
    expect(addressKey({ ...home, unit: '#4' })).toBe(a);
    expect(addressKey({ ...home, unit: 'unit 4' })).toBe(a);
    expect(addressKey({ ...home, unit: 'Apt 5' })).not.toBe(a);
  });

  it('is null for an address too incomplete to compare', () => {
    expect(addressKey({ street: '', postal: 'V9T5V3' })).toBeNull();
    expect(addressKey({ street: '1 Main St', postal: '' })).toBeNull();
    expect(addressKey(null)).toBeNull();
  });
});

describe('priorUsesAtAddress', () => {
  const o = (address: object, f = 'fulfilled', p = 'paid') => ({ address, fulfillment_status: f, payment_status: p });

  it('counts earlier orders to the same address, in any spelling', () => {
    expect(priorUsesAtAddress([o({ street: '3206 Arrowsmith Rd', postal: 'v9t5v3' })], home)).toBe(1);
  });

  it('does not count a different address or a cancelled order', () => {
    expect(priorUsesAtAddress([o({ street: '9 Other Ave', postal: 'V9T5V3' })], home)).toBe(0);
    expect(priorUsesAtAddress([o(home, 'cancelled')], home)).toBe(0);
    expect(priorUsesAtAddress([o(home, 'unfulfilled', 'cancelled')], home)).toBe(0);
  });
});

// A stub of the one query couponAddressRefusal makes.
function sbWith(rows: object[] | null, error: string | null = null) {
  const q = {
    select: () => q, eq: () => q,
    range: async () => ({ data: rows, error: error ? { message: error } : null, count: rows ? rows.length : 0 }),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { from: () => q } as any;
}

describe('couponAddressRefusal', () => {
  const used = [{ address: home, fulfillment_status: 'fulfilled', payment_status: 'paid' }];

  it('refuses when the address already used the code up to its limit', async () => {
    expect(await couponAddressRefusal(sbWith(used), 'bf15', home, 1)).toMatch(/already been used for an order to this shipping address/);
  });

  it('allows it under the limit, at a new address, or with no code', async () => {
    expect(await couponAddressRefusal(sbWith(used), 'BF15', home, 2)).toBeNull();
    expect(await couponAddressRefusal(sbWith(used), 'BF15', { street: '1 New St', postal: 'V8V 1A1' }, 1)).toBeNull();
    expect(await couponAddressRefusal(sbWith(used), undefined, home, 1)).toBeNull();
  });

  it('FAILS OPEN on a lookup error rather than blocking the sale', async () => {
    expect(await couponAddressRefusal(sbWith(null, 'boom'), 'BF15', home, 1)).toBeNull();
  });
});

describe('wiring', () => {
  const root = join(__dirname, '..', '..');
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('checkout refuses through it, after the code validates, only for a limited code', () => {
    const src = strip(readFileSync(join(root, 'src/lib/checkout.ts'), 'utf8'));
    const valid = src.indexOf('if (discountResult?.valid) {');
    const gate = src.indexOf('if (discountResult.perAccountLimit != null) {');
    const call = src.indexOf('couponAddressRefusal(sb, discountResult.code, input.address, discountResult.perAccountLimit)');
    expect(valid).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(valid);
    expect(call).toBeGreaterThan(gate);
    expect(src.slice(call, call + 300)).toMatch(/if \(atAddress\) return \{ ok: false, error: atAddress \}/);
  });

  it('a reusable code ("One-time use per account" unticked) reports NO limit', () => {
    const src = strip(readFileSync(join(root, 'src/lib/coupons.ts'), 'utf8'));
    expect(src).toMatch(/perAccountLimit: data\.login_required !== false \? \(Number\(data\.per_account_limit \?\? 1\) \|\| 1\) : undefined/);
  });
});

describe('the BF15 welcome email', () => {
  it('tells subscribers to create an account or sign in, and that it is one use per customer', () => {
    const b = bfWelcomeBlock();
    expect(b).toMatch(/Create a free account \(or sign in\) at checkout/);
    expect(b).toMatch(/One use per customer/);
  });
});
