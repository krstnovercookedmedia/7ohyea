// Totals across a set of orders.
//
// Split out of the admin component so the arithmetic is testable and so money is
// summed in integer cents. Adding floats gives 12.1 + 12.2 = 24.299999999999997,
// which then prints as $24.30 in one place and $24.29 in another depending on
// where the rounding lands — the kind of discrepancy that makes an operator
// distrust every other number on the page.

export interface TotalledOrder {
  subtotal?: number | null;
  shipping?: number | null;
  tax?: number | null;
  discount_amount?: number | null;
  points_discount?: number | null;
  total?: number | null;
}

export interface OrderTotals {
  count: number;
  /** Goods only, before shipping, tax and discounts. */
  products: number;
  shipping: number;
  tax: number;
  /** Coupon + loyalty, as a positive number to be subtracted. */
  discounts: number;
  total: number;
}

/** Cents, so a null/undefined/NaN field contributes nothing rather than NaN. */
function cents(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function orderTotals(rows: TotalledOrder[]): OrderTotals {
  let products = 0, shipping = 0, tax = 0, discounts = 0, total = 0;
  for (const o of rows) {
    products  += cents(o.subtotal);
    shipping  += cents(o.shipping);
    tax       += cents(o.tax);
    discounts += cents(o.discount_amount) + cents(o.points_discount);
    total     += cents(o.total);
  }
  return {
    count: rows.length,
    products: products / 100,
    shipping: shipping / 100,
    tax: tax / 100,
    discounts: discounts / 100,
    total: total / 100,
  };
}
