import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { orderLineLabel, orderLineAmount, orderLines } from './orderLine';
import { packPrice, type Product } from './products';

// A tablet: sold by the item, priced by a pack ladder.
const TABLET = {
  id: 'pineapple-15', name: '15 mg 7OH Tablet - Pineapple', price: 2.65,
  packPrices: { 1: 2.65, 10: 25, 100: 238 },
} as unknown as Product;

// A powder: quantities stored in TENTHS of a gram, so pack 10 is 1 g.
const POWDER = {
  id: 'powder-7oh-81', name: '81% pure 7OH powder', price: 10,
  packPrices: { 5: 50, 10: 97, 500: 3800 },
  unit: { label: 'g', per: 10 },
} as unknown as Product;

const CATALOG = [TABLET, POWDER];

describe('orderLineLabel', () => {
  // 🔴 The reported bug, in its own case. A customer bought one 100-pack and
  // the receipt said "× 1".
  it('names the PACK SIZE, not the number of packs', () => {
    expect(orderLineLabel(TABLET.name, 1, 100)).toBe('15 mg 7OH Tablet - Pineapple — 100-pack');
    expect(orderLineLabel(TABLET.name, 1, 100)).not.toMatch(/× 1$/);
  });

  it('shows both numbers when more than one pack was bought', () => {
    expect(orderLineLabel(TABLET.name, 3, 10)).toBe('15 mg 7OH Tablet - Pineapple — 10-pack × 3');
  });

  // 🔴 The second reported bug: the admin row read "10-pack · 10 units" for one
  // gram, which on the packing screen reads as TEN grams.
  it('labels a powder by WEIGHT, and never as a pack or a unit count', () => {
    const label = orderLineLabel(POWDER.name, 1, 10, POWDER.unit);
    expect(label).toBe('81% pure 7OH powder — 1 g');
    expect(label).not.toMatch(/pack|unit/i);
  });

  it('keeps fractional grams', () => {
    expect(orderLineLabel(POWDER.name, 1, 5, POWDER.unit)).toBe('81% pure 7OH powder — 0.5 g');
    expect(orderLineLabel(POWDER.name, 2, 500, POWDER.unit)).toBe('81% pure 7OH powder — 50 g × 2');
  });

  // A powder at pack 1 is a real size (0.1 g), not a bare item — so `unit`
  // decides, never the pack number alone.
  it('labels a powder even at pack 1', () => {
    expect(orderLineLabel(POWDER.name, 1, 1, POWDER.unit)).toBe('81% pure 7OH powder — 0.1 g');
  });

  // The common case must not get wordier. "Berry Cherry — Single × 3" is worse
  // than what it replaced.
  it('leaves a single-unit item in the plain form', () => {
    expect(orderLineLabel(TABLET.name, 3, 1)).toBe('15 mg 7OH Tablet - Pineapple × 3');
    expect(orderLineLabel(TABLET.name, 3)).toBe('15 mg 7OH Tablet - Pineapple × 3');
  });

  it('treats a missing or nonsense quantity as one', () => {
    expect(orderLineLabel('X', 0, 0)).toBe('X × 1');
    expect(orderLineLabel('X', NaN, null)).toBe('X × 1');
    expect(orderLineLabel('X', -4, -9)).toBe('X × 1');
  });
});

describe('orderLineAmount', () => {
  // 🔴 The half that made the receipt contradict its own total: $2.65 for a
  // hundred tablets, under a $238.13 order.
  it('charges the PACK price, never the per-unit price × packs', () => {
    expect(orderLineAmount(TABLET, 1, 100)).toBe(238);
    expect(orderLineAmount(TABLET, 1, 100)).not.toBe(TABLET.price * 1);
  });

  it('multiplies by the number of packs', () => {
    expect(orderLineAmount(TABLET, 3, 10)).toBe(75);
    expect(orderLineAmount(POWDER, 2, 10)).toBe(194);
  });

  // 🔑 The receipt has to reconcile to the total the customer was charged, and
  // `priceOrder` sums exactly `packPrice(p, pack) * qty`. Anything else here
  // would produce a receipt whose lines do not add up to its own footer.
  it('agrees with what priceOrder sums', () => {
    for (const [p, qty, pack] of [[TABLET, 1, 100], [TABLET, 4, 10], [POWDER, 2, 5]] as const) {
      expect(orderLineAmount(p, qty, pack)).toBeCloseTo(packPrice(p, pack) * qty, 10);
    }
  });

  it('falls back to price × quantity for a size with no ladder entry', () => {
    // 20 is not in TABLET's ladder; `packListPrice` charges full price for the
    // units asked for, which can never undercharge.
    expect(orderLineAmount(TABLET, 1, 20)).toBe(53);
  });

  it('applies a percentage sale', () => {
    const onSale = { ...TABLET, salePercent: 15 } as unknown as Product;
    expect(orderLineAmount(onSale, 1, 100)).toBe(202.3);
  });
});

describe('orderLines', () => {
  it('resolves names, labels and amounts from the catalogue', () => {
    expect(orderLines([{ id: 'powder-7oh-81', qty: 1, pack: 10 }], CATALOG)).toEqual([
      { id: 'powder-7oh-81', label: '81% pure 7OH powder — 1 g', amount: 97 },
    ]);
  });

  // ⚠️ A retired product still has to appear, or the lines stop adding up to
  // the total with nothing on screen saying why. Eight products are switched
  // off on purpose, so this is reachable.
  it('keeps a line for an unknown product, with no amount', () => {
    const [line] = orderLines([{ id: 'gone-99', qty: 2 }], CATALOG);
    expect(line.label).toBe('gone-99 × 2');
    expect(line.amount).toBeNull();
  });

  it('survives a missing items array', () => {
    expect(orderLines(undefined as never, CATALOG)).toEqual([]);
  });
});

// ── The callers ────────────────────────────────────────────────────────────
//
// 🔑 Every one of these was its own copy of the same arithmetic, and on
// 2026-09-14 three of the four were wrong in the same way. Grep assertions,
// because the pages are client components reading a live database and the
// project has no DOM test setup — what is checkable statically is that none of
// them has gone back to computing a line itself.

const src = (p: string) => readFileSync(join(process.cwd(), 'src', p), 'utf8');

/** Comments describe the bug; matching them reports the fix as the fault. */
function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

describe('the surfaces that list an order', () => {
  it('the confirmation email builds its table from orderLines', () => {
    const s = noComments(src('app/api/orders/route.ts'));
    expect(s).toMatch(/orderItemsHtml\(\s*orderLines\(/);
    // The exact expression that shipped the bug.
    expect(s).not.toMatch(/price:\s*product\??\.price/);
  });

  it('the abandoned-cart email uses the same builder', () => {
    const s = noComments(src('app/api/cron/abandoned-cart/route.ts'));
    expect(s).toMatch(/orderLines\(/);
    expect(s).not.toMatch(/name:\s*p\.name/);
  });

  it('orderItemsHtml does no arithmetic of its own', () => {
    const s = noComments(src('lib/email.ts'));
    const fn = s.slice(s.indexOf('export function orderItemsHtml'));
    const body = fn.slice(0, fn.indexOf('\n}') + 2);
    // 🔴 The two callers disagreed about what `price` meant, so the renderer
    // multiplying by qty could only ever be right for one of them. The rule is
    // that quantities are not this function's business AT ALL — asserting on
    // the multiplication alone is too narrow, and `* (l.qty ?? 1)` walked
    // straight through that version of the check.
    expect(body).not.toMatch(/qty/i);
    expect(body).toMatch(/l\.amount/);
    // Product names are admin-editable and go into HTML.
    expect(body).toMatch(/escapeHtml\(/);
  });

  it("the customer's order page prices by the pack", () => {
    const s = noComments(src('app/account/orders/[id]/page.tsx'));
    expect(s).toMatch(/orderLineAmount\(product, qty, pack\)/);
    expect(s).not.toMatch(/product\.price \* qty/);
    // A reorder that drops the pack rebuilds a 100-pack as one tablet.
    expect(s).toMatch(/addItem\(item\.id, item\.qty, item\.pack/);
  });

  it("the customer's order list prices by the pack", () => {
    const s = noComments(src('app/account/page.tsx'));
    expect(s).toMatch(/orderLineAmount\(product, qty, pack\)/);
    expect(s).not.toMatch(/product\.price \* qty/);
  });

  it('the admin row labels a powder by weight', () => {
    const s = noComments(src('app/admin/page.tsx'));
    // The literal that printed "10-pack · 10 units" for one gram must now sit
    // behind the `unit` check rather than being the only branch.
    expect(s).toMatch(/unit\s*\n?\s*\?\s*packTierLabel\(pack, unit\)/);
    expect(s).toMatch(/cleanUnit\(p\.unit\)/);
    // The interface has to carry the column, or the map is silently all-empty
    // and every powder goes back to reading "10-pack · 10 units".
    expect(s).toMatch(/unit\?:\s*\{\s*label: string; per: number\s*\}\s*\|\s*null/);
  });
});
