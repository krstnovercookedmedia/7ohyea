import { describe, it, expect } from 'vitest';
import { orderTotals } from './orderTotals';

// These figures get read as fact and reconciled against a bank balance, so the
// failure that matters is a quiet one-cent drift, not a crash.

describe('orderTotals', () => {
  it('separates shipping from the order total', () => {
    const t = orderTotals([
      { subtotal: 3.50, shipping: 18.85, tax: 2.91, total: 25.26 },
      { subtotal: 7.00, shipping: 15.35, tax: 2.91, total: 25.26 },
    ]);
    expect(t.count).toBe(2);
    expect(t.products).toBe(10.50);
    expect(t.shipping).toBe(34.20);
    expect(t.total).toBe(50.52);
  });

  it('sums in cents so float drift never reaches the screen', () => {
    // 12.1 + 12.2 is 24.299999999999997 in float arithmetic, which can print as
    // $24.29 or $24.30 depending on where it gets rounded.
    const t = orderTotals([{ shipping: 12.1 }, { shipping: 12.2 }]);
    expect(t.shipping).toBe(24.3);
  });

  it('stays exact across many rows', () => {
    const t = orderTotals(Array.from({ length: 100 }, () => ({ shipping: 0.07, total: 0.07 })));
    expect(t.shipping).toBe(7);
    expect(t.total).toBe(7);
  });

  it('treats a missing or null field as zero, not NaN', () => {
    // Older rows predate some columns; one NaN would poison the whole column.
    const t = orderTotals([{ total: 10 }, { subtotal: null, shipping: undefined, total: 5 }]);
    expect(t.total).toBe(15);
    expect(t.shipping).toBe(0);
    expect(t.products).toBe(0);
  });

  it('ignores a non-numeric value rather than propagating NaN', () => {
    const t = orderTotals([{ shipping: 'oops' as unknown as number, total: 10 }]);
    expect(t.shipping).toBe(0);
    expect(t.total).toBe(10);
  });

  it('combines coupon and loyalty discounts into one positive figure', () => {
    const t = orderTotals([{ discount_amount: 5, points_discount: 2.5 }]);
    expect(t.discounts).toBe(7.5);
  });

  it('returns zeroes for an empty set', () => {
    expect(orderTotals([])).toEqual({ count: 0, products: 0, shipping: 0, tax: 0, discounts: 0, total: 0 });
  });
});
