import { describe, it, expect } from 'vitest';
import { createOrderSchema, contactSchema, subscribeSchema, reviewSchema, orderLine } from './schemas';

// A schema that accepts everything is worse than no schema, because it reads as
// protection. These check the rejections, not just the happy path.

const VALID_ORDER = {
  email: 'buyer@example.com',
  name: 'A Buyer',
  items: [{ id: 'tab-a', qty: 2, pack: 10 }],
  address: { street: '1 Main St', city: 'Vancouver', province: 'BC', postal: 'V6B1A1' },
  payment_method: 'card',
};

describe('createOrderSchema', () => {
  it('accepts a well-formed order', () => {
    const r = createOrderSchema.safeParse(VALID_ORDER);
    expect(r.success).toBe(true);
  });

  it('normalises the email', () => {
    const r = createOrderSchema.safeParse({ ...VALID_ORDER, email: '  BUYER@Example.COM ' });
    expect(r.success && r.data.email).toBe('buyer@example.com');
  });

  it('rejects a missing or malformed email', () => {
    for (const email of [undefined, '', 'not-an-email', 'a@b', 'x'.repeat(300) + '@e.com']) {
      expect(createOrderSchema.safeParse({ ...VALID_ORDER, email }).success, String(email)).toBe(false);
    }
  });

  it('rejects an empty cart and an absurdly large one', () => {
    expect(createOrderSchema.safeParse({ ...VALID_ORDER, items: [] }).success).toBe(false);
    const many = Array.from({ length: 51 }, () => ({ id: 'tab-a', qty: 1 }));
    expect(createOrderSchema.safeParse({ ...VALID_ORDER, items: many }).success).toBe(false);
  });

  it('rejects quantities that are zero, negative, fractional or absurd', () => {
    for (const qty of [0, -5, 1.5, 100000, NaN, Infinity, 'abc']) {
      expect(orderLine.safeParse({ id: 'x', qty }).success, String(qty)).toBe(false);
    }
  });

  it('rejects unknown payment methods', () => {
    expect(createOrderSchema.safeParse({ ...VALID_ORDER, payment_method: 'bitcoin' }).success).toBe(false);
    // Absent is fine — the pipeline defaults to e-Transfer.
    const { payment_method, ...rest } = VALID_ORDER; void payment_method;
    expect(createOrderSchema.safeParse(rest).success).toBe(true);
  });

  it('rejects a negative claimed shipping amount', () => {
    expect(createOrderSchema.safeParse({ ...VALID_ORDER, shipping: -50 }).success).toBe(false);
  });

  it('rejects negative or non-numeric point redemptions', () => {
    for (const points_redeem of [-1, 'lots', NaN]) {
      expect(createOrderSchema.safeParse({ ...VALID_ORDER, points_redeem }).success, String(points_redeem)).toBe(false);
    }
  });

  it('caps oversized strings rather than letting them through', () => {
    const huge = 'x'.repeat(50_000);
    expect(createOrderSchema.safeParse({ ...VALID_ORDER, name: huge }).success).toBe(false);
    expect(createOrderSchema.safeParse({ ...VALID_ORDER, discount_code: huge }).success).toBe(false);
  });

  it('truncates long attribution values rather than rejecting the order', () => {
    // Non-critical metadata must not cost a sale. A shopper arriving from a long
    // UTM-laden URL is exactly the sort of visitor you least want to 400.
    const r = createOrderSchema.safeParse({
      ...VALID_ORDER,
      attribution: { landing: '/shop?' + 'utm_content=x&'.repeat(200), source: 'google' },
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.attribution!.landing.length).toBe(300);
  });

  it('coerces non-string attribution values instead of failing', () => {
    const r = createOrderSchema.safeParse({ ...VALID_ORDER, attribution: { ts: 1234567890 } });
    expect(r.success).toBe(true);
  });

  it('keeps unknown keys instead of dropping data the route still reads', () => {
    // The route reads body.attribution and cookie fields; stripping unknowns
    // would silently break attribution.
    const r = createOrderSchema.safeParse({ ...VALID_ORDER, somethingElse: 'kept' });
    expect(r.success).toBe(true);
  });
});

describe('contactSchema', () => {
  it('requires a message', () => {
    expect(contactSchema.safeParse({ message: '' }).success).toBe(false);
    expect(contactSchema.safeParse({}).success).toBe(false);
    expect(contactSchema.safeParse({ message: 'Hello, do you ship to Ontario?' }).success).toBe(true);
  });

  it('bounds the message so a body cannot be used as storage', () => {
    expect(contactSchema.safeParse({ message: 'x'.repeat(50_000) }).success).toBe(false);
  });
});

describe('subscribeSchema', () => {
  it('takes only a valid email', () => {
    expect(subscribeSchema.safeParse({ email: 'a@example.com' }).success).toBe(true);
    expect(subscribeSchema.safeParse({ email: 'nope' }).success).toBe(false);
    expect(subscribeSchema.safeParse({}).success).toBe(false);
  });
});

describe('reviewSchema', () => {
  it('bounds the rating to 1-5', () => {
    for (const rating of [0, 6, -1, 2.5, 'five']) {
      expect(reviewSchema.safeParse({ product_id: 'p', name: 'n', rating, comment: 'x'.repeat(20) }).success, String(rating)).toBe(false);
    }
    expect(reviewSchema.safeParse({ product_id: 'p', name: 'n', rating: 5, comment: 'x'.repeat(20) }).success).toBe(true);
  });

  it('enforces a minimum comment length, matching the existing rule', () => {
    expect(reviewSchema.safeParse({ product_id: 'p', name: 'n', rating: 5, comment: 'short' }).success).toBe(false);
  });
});
