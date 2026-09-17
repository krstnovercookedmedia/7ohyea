import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanProductIds, isScoped, eligibleSubtotal, couponSavings } from './couponScope';

// 🔴 Every discount code discounted the WHOLE subtotal and there was no way to
// say otherwise. MOJITO15 — named after one product — came off a $139 order of
// Fruit Punch tablets. Owner, 2026-09-17: "The mojito15 code has been applying
// to everything…. codes like this need to apply to specific products."
//
// 🔑 It hid for weeks because the admin order screen showed NO MONEY: quantities
// but no prices, no code, no total. The money block and this rule shipped
// together on purpose — a rule nobody can audit is how this happened.

const read = (...p: string[]) => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');
const strip = (s: string) => s.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

const LINES = [
  { id: 'mojito-15', amount: 30 },
  { id: 'fruit-punch-50', amount: 139 },
  { id: 'berry-cherry-15', amount: 12.5 },
];
const SUBTOTAL = 181.5;

describe('reading the stored scope', () => {
  it('⚠️ an absent or empty column means the WHOLE order', () => {
    // What every code that predates this has. Nothing working today may change.
    for (const v of [null, undefined, [], 'nonsense', 42, {}]) {
      expect(cleanProductIds(v), String(v)).toEqual([]);
      expect(isScoped(v), String(v)).toBe(false);
    }
  });

  it('lower-cases and de-duplicates', () => {
    // Matching is case-insensitive, so a stored `Mojito-15` that never matched
    // would make the code silently refuse every cart.
    expect(cleanProductIds(['Mojito-15', ' MOJITO-15 ', 'mojito-15'])).toEqual(['mojito-15']);
  });

  it('drops blanks rather than storing them', () => {
    expect(cleanProductIds(['mojito-15', '', '   ', null])).toEqual(['mojito-15']);
  });
});

describe('what a code is allowed to discount', () => {
  it('an unscoped code still gets the whole subtotal', () => {
    expect(eligibleSubtotal(LINES, [], SUBTOTAL)).toBe(SUBTOTAL);
    expect(eligibleSubtotal(undefined, null, SUBTOTAL)).toBe(SUBTOTAL);
  });

  it('🔴 a scoped code gets ONLY its own products lines', () => {
    expect(eligibleSubtotal(LINES, ['mojito-15'], SUBTOTAL)).toBe(30);
    expect(eligibleSubtotal(LINES, ['mojito-15', 'berry-cherry-15'], SUBTOTAL)).toBe(42.5);
  });

  it('🔴 a scoped code with NO lines gets ZERO, never the subtotal', () => {
    // The whole bug, as a fallback: a caller that forgot to pass its lines
    // would otherwise get the code applied to everything — silently, which is
    // exactly how it behaved for its entire life. Fail closed on money.
    expect(eligibleSubtotal(undefined, ['mojito-15'], SUBTOTAL)).toBe(0);
    expect(eligibleSubtotal([], ['mojito-15'], SUBTOTAL)).toBe(0);
  });

  it('matches ids case-insensitively on both sides', () => {
    expect(eligibleSubtotal([{ id: 'MOJITO-15', amount: 30 }], ['mojito-15'], 30)).toBe(30);
  });

  it('is zero when the cart holds none of the named products', () => {
    expect(eligibleSubtotal(LINES, ['grape-15'], SUBTOTAL)).toBe(0);
  });
});

describe('what it takes off', () => {
  it('🔴 a percentage applies to the eligible part, not the order', () => {
    // The reported bug in one number: 15% of a $30 mojito line is $4.50, not
    // 15% of the $181.50 order.
    expect(couponSavings('percent', 15, 30)).toBe(4.5);
    expect(couponSavings('percent', 15, SUBTOTAL)).toBe(27.23);
  });

  it('🔴 a fixed amount is capped at the eligible part', () => {
    // "$20 off mojito" must not take $20 off an order holding $6 of mojito and
    // $200 of something else.
    expect(couponSavings('fixed', 20, 6)).toBe(6);
    expect(couponSavings('fixed', 20, 100)).toBe(20);
  });

  it('takes nothing off when nothing qualifies', () => {
    expect(couponSavings('percent', 15, 0)).toBe(0);
    expect(couponSavings('fixed', 20, 0)).toBe(0);
  });
});

describe('the pipeline applies it', () => {
  const COUPONS = strip(read('lib', 'coupons.ts'));
  const CHECKOUT = strip(read('lib', 'checkout.ts'));
  const DISCOUNT_ROUTE = strip(read('app', 'api', 'discount', 'route.ts'));
  const PANEL = strip(read('app', 'admin', 'page.tsx'));

  it('🔴 validateDiscount computes the saving on the ELIGIBLE part', () => {
    expect(COUPONS).toContain('eligibleSubtotal(lines, productIds, subtotal)');
    expect(COUPONS).toContain('couponSavings(data.type, data.value, eligible)');
    // The expression it replaces. Either half coming back reinstates the bug.
    expect(COUPONS).not.toMatch(/subtotal \* \(data\.value \/ 100\)/);
    expect(COUPONS).not.toMatch(/Math\.min\(Number\(data\.value\), subtotal\)/);
  });

  it('🔴 refuses a scoped code the cart does not qualify for', () => {
    expect(COUPONS).toMatch(/productIds\.length && eligible <= 0/);
    // Named as a scope problem, not a bad code — the customer typed it right.
    expect(COUPONS).toMatch(/only applies to certain products/i);
  });

  it('🔴 checkout passes the priced lines, built from the CATALOGUE', () => {
    // Without them a scoped code refuses every order; with client-sent amounts
    // a crafted request would decide its own saving.
    expect(CHECKOUT).toMatch(/validateDiscount\(sb, input\.discount_code, subtotal, input\.token, pricedLines\)/);
    expect(CHECKOUT).toMatch(/pricedLines\.push\(\{ id: p\.id, amount: lineAmount \}\)/);
    expect(CHECKOUT).toMatch(/packPrice\(p, pack\) \* qty/);
  });

  it('🔴 the live check prices the cart server-side, never from the body', () => {
    expect(DISCOUNT_ROUTE).toContain('await getProducts()');
    expect(DISCOUNT_ROUTE).toMatch(/packPrice\(p, it\.pack \?\? 1\) \* it\.qty/);
    // An amount arriving in the request must not be believed.
    expect(DISCOUNT_ROUTE).not.toMatch(/amount: it\.amount/);
  });

  it('the admin always sends an ARRAY, so the last product can be cleared', () => {
    // JSON.stringify drops undefined keys, so unticking the last box would
    // appear to save and change nothing — the clearableFields.test.ts rule.
    expect(PANEL).toMatch(/product_ids: form\.product_ids\?\.length \? form\.product_ids : \[\]/);
  });

  it('⚠️ the codes LIST shows the scope, not only the editor', () => {
    // A restriction you must open a form to discover is one nobody checks,
    // which is how this ran against every order for weeks.
    // ⚠️ Matched on the JSX, not on the rendered sentence: the label is
    // `{n} product{n === 1 ? '' : 's'} only`, so the literal "products only"
    // never appears in the source and the obvious assertion fails against
    // correct markup.
    expect(PANEL).toMatch(/c\.product_ids\?\.length \?/);
    expect(PANEL).toMatch(/\} only/);
    expect(PANEL).toMatch(/whole order/);
  });
});

describe('the admin order screen shows the money', () => {
  const PANEL = strip(read('app', 'admin', 'page.tsx'));
  // Bounded by the next top-level function, not by a named one — `ImageField`
  // sits ABOVE OrderDetail in the file, so slicing to it produced an empty
  // string and every assertion below "passed" against nothing.
  const detail = (() => {
    const start = PANEL.indexOf('function OrderDetail');
    expect(start, 'OrderDetail not found').toBeGreaterThan(-1);
    const end = PANEL.indexOf('\nfunction ', start + 1);
    return PANEL.slice(start, end < 0 ? undefined : end);
  })();

  it('🔴 prints the discount, the code, and the total', () => {
    // Its absence is why this went unnoticed: quantities were listed, money was
    // not, so the only way to see what a customer paid was their own screenshot.
    for (const label of ['Subtotal', 'Discount', 'Shipping', 'Tax', 'Total']) {
      expect(detail, label).toContain(label);
    }
    expect(detail).toMatch(/o\.discount_code/);
    expect(detail).toMatch(/o\.discount_amount/);
  });

  it('⚠️ reads the stored figures rather than recomputing them', () => {
    // A second implementation of the pricing would eventually disagree with
    // priceOrder, and then this screen would be confidently wrong instead of
    // merely silent.
    expect(detail).not.toMatch(/packPrice\(/);
    expect(detail).toMatch(/value=\{o\.total\}/);
  });
});

// ── Editing an existing code ───────────────────────────────────────────────
//
// 🔴 There was no edit at all. The only way to change a live code was to delete
// it and make a new one — which loses `uses_count` and, because
// `coupon_redemptions` files a redemption under the code's TEXT rather than its
// id, every record of who had already used it. So scoping MOJITO15 to its own
// products had no safe route: recreating it would have let every customer who
// had already redeemed it redeem it again.
describe('editing a discount code', () => {
  const PANEL = strip(read('app', 'admin', 'page.tsx'));
  const ROUTE = strip(read('app', 'api', 'admin', 'discount-codes', 'route.ts'));
  const promos = (() => {
    const start = PANEL.indexOf('function PromotionsSection');
    expect(start, 'PromotionsSection not found').toBeGreaterThan(-1);
    const end = PANEL.indexOf('\nfunction ', start + 1);
    return PANEL.slice(start, end < 0 ? undefined : end);
  })();

  it('offers an Edit button on each code', () => {
    expect(promos).toMatch(/onClick=\{\(\) => startEditCode\(c\)\}/);
  });

  it('🔴 updates the code it opened instead of creating a second one', () => {
    // A PATCH, with the row's id. Posting would mint a duplicate of a live code
    // and leave the original running.
    expect(promos).toMatch(/method: editingId \? 'PATCH' : 'POST'/);
    expect(promos).toMatch(/id: editingId/);
  });

  it('🔴 never sends the code text on an edit', () => {
    expect(promos).toMatch(/code: undefined/);
  });

  it('🔴 and the ROUTE drops it too, so the form is not the only guard', () => {
    // Hiding a field is a hint to a browser; this is the rule. The order-delete
    // route follows the same pattern for the same reason.
    expect(ROUTE).toMatch(/delete \(fields as Record<string, unknown>\)\.code;/);
    expect(ROUTE).toMatch(/delete \(fields as Record<string, unknown>\)\.uses_count;/);
  });

  it('shows the code read-only while editing, with the reason', () => {
    // An input that silently ignores what you type is worse than one that
    // explains itself.
    expect(promos).toMatch(/editingId \? \(/);
    expect(promos).toMatch(/readOnly/);
    expect(promos).toMatch(/cannot be renamed/i);
  });

  it('⚠️ checks the response rather than reporting success blindly', () => {
    // aFetch does not throw on a 4xx. A rejected save reported as done would
    // send the owner off believing a code was scoped while it still applied to
    // everything — the exact bug being fixed.
    expect(promos).toMatch(/if \(!res\.ok \|\| d\.error\)/);
  });

  it('opens on a COPY of the row, and Cancel restores nothing to the table', () => {
    // Editing the row object in place would rewrite the table under the reader
    // as they typed, and Cancel would have nothing to restore from.
    expect(promos).toMatch(/setForm\(\{ \.\.\.c, product_ids: c\.product_ids \?\? \[\] \}\)/);
    expect(promos).toMatch(/const closeForm = \(\) =>/);
  });

  it('a new code still starts blank, not on the last one edited', () => {
    expect(promos).toMatch(/const startNewCode = \(\) => \{ setEditingId\(null\); setForm\(BLANK_CODE\);/);
  });
});

// ── Minimum order ──────────────────────────────────────────────────────────
//
// Asked for 2026-09-17: a code that only works once the customer has spent a
// certain amount. 🔑 The RULE already existed — `min_order` has been a column
// since 2026-08-26 and `validateDiscount` has always refused a code below it —
// but there was no field anywhere to set it, so it could only ever be applied
// by writing SQL by hand. A validator wired to nothing is not a rule the store
// enforces, and the two look identical from outside: the same lesson
// `isCanadianPostal` taught when it gated one decision and nothing else.
describe('a code that needs a minimum spend', () => {
  const COUPONS = strip(read('lib', 'coupons.ts'));
  const PANEL = strip(read('app', 'admin', 'page.tsx'));
  const promos = (() => {
    const start = PANEL.indexOf('function PromotionsSection');
    const end = PANEL.indexOf('\nfunction ', start + 1);
    return PANEL.slice(start, end < 0 ? undefined : end);
  })();

  it('checkout still refuses the code below the minimum', () => {
    expect(COUPONS).toMatch(/data\.min_order && subtotal < Number\(data\.min_order\)/);
    // Tells them how much more, rather than "that code doesn't look right" —
    // the code is real and they typed it correctly.
    expect(COUPONS).toMatch(/works on orders over/i);
  });

  it('🔴 is measured on the ORDER subtotal, not the scoped part', () => {
    // With a product scope there are two plausible readings and they differ by
    // a lot. "Spend $100, get 15% off mojito" is the natural one, and it is
    // what the check does — the minimum test reads `subtotal`, never
    // `eligible`, and it sits ABOVE the scope maths that computes it.
    const min = COUPONS.indexOf('data.min_order');
    const elig = COUPONS.indexOf('eligibleSubtotal(');
    expect(min).toBeGreaterThan(-1);
    expect(elig).toBeGreaterThan(min);
    expect(COUPONS).not.toMatch(/eligible < Number\(data\.min_order\)/);
  });

  it('the admin has a field for it at last', () => {
    expect(promos).toMatch(/label="Minimum order \(blank = none\)"/);
  });

  it('🔴 sends NULL when cleared, never undefined', () => {
    // JSON.stringify drops undefined keys, so clearing the minimum would appear
    // to save and change nothing — the clearableFields.test.ts rule, and the
    // same slip that once made `badge`, `compare_at`, `stock` and `cost`
    // impossible to empty.
    expect(promos).toMatch(/min_order: minRaw \? Number\(minRaw\) : null/);
  });

  it('⚠️ validates strictly, and NOT with parseFloat', () => {
    // parseFloat('100%') is 100 and Number('1e3') is 1000 — both finite, both
    // through a lazy check, neither typed by a person. A wrong minimum locks a
    // live code out of every order, silently.
    expect(promos).toContain(String.raw`/^\d*\.?\d+$/.test(minRaw)`);
    expect(promos).not.toMatch(/parseFloat\(form\.min_order/);
  });

  it('refuses zero rather than storing a minimum that means nothing', () => {
    // ⚠️ Asserts the CONDITION, not just the message. The first version matched
    // only the sentence, which survives happily inside `if (false)` — a guard's
    // text is not its behaviour, the same trap as the `sendShippedEmail` call
    // that stayed in place while `false &&` stopped it running.
    expect(promos).toContain('if (minRaw && Number(minRaw) <= 0) {');
    expect(promos).toMatch(/leave the minimum blank rather than setting it to zero/i);
  });

  it('shows it in the codes list', () => {
    expect(promos).toMatch(/min \$\$\{Number\(c\.min_order\)\.toFixed\(2\)\}/);
  });
});
