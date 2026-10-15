import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { productSales, apportion, unitsSold, repeatRate, type SalesProduct, type SalesOrder } from './productSales';

/**
 * Sales by product — the breakdown Reports never had.
 *
 * Nearly every check below is really one property: **the table must describe
 * the catalogue, not the order book.** Kyle asked for the bottom performers as
 * well as the top, and a table grouped out of orders structurally cannot show
 * a product that sold nothing — the rows worth acting on are the ones missing.
 */

// A tablet and a powder, because the two count quantities in different units
// and that is where this goes wrong.
const TAB: SalesProduct = {
  id: 'cherry-30', name: '30 mg Tablet — Cherry', price: 5.25,
  packPrices: { 1: 5.25, 10: 50, 100: 450 }, salePercent: 0, unit: undefined, active: true,
};
const POWDER: SalesProduct = {
  id: 'powder-7oh-81', name: '81% 7OH Powder', price: 8,
  // Quantities are TENTHS of a gram: `10` is one gram.
  packPrices: { 5: 45, 10: 80, 500: 3000 }, salePercent: 0,
  unit: { label: 'g', per: 10 }, active: true,
};
const QUIET: SalesProduct = {
  id: 'mojito-15', name: '15 mg Tablet — Mojito', price: 2.65,
  packPrices: { 1: 2.65, 10: 25 }, salePercent: 0, unit: undefined, active: true,
};
const CATALOG = [TAB, POWDER, QUIET];

const order = (o: Partial<SalesOrder>): SalesOrder => ({ items: [], subtotal: 0, ...o });
const row = (rows: ReturnType<typeof productSales>, id: string) => rows.find(r => r.id === id)!;

describe('productSales', () => {
  it('🔴 lists a product that sold NOTHING', () => {
    // The whole reason this is seeded from the catalogue. Kyle's question is
    // "which SKUs should I drop?", and a breakdown grouped from orders answers
    // only the opposite one — the weak products are precisely the rows that
    // would be absent.
    const rows = productSales(
      [order({ items: [{ id: 'cherry-30', qty: 1, pack: 10 }], subtotal: 50 })],
      CATALOG,
    );
    expect(rows.map(r => r.id).sort()).toEqual(['cherry-30', 'mojito-15', 'powder-7oh-81']);
    expect(row(rows, 'mojito-15')).toMatchObject({ revenue: 0, units: 0, orders: 0, buyers: 0 });
  });

  it('sorts best first, so the zero rows fall to the bottom on their own', () => {
    const rows = productSales([
      order({ items: [{ id: 'cherry-30', qty: 1, pack: 10 }], subtotal: 50 }),
      order({ items: [{ id: 'powder-7oh-81', qty: 1, pack: 500 }], subtotal: 3000 }),
    ], CATALOG);
    expect(rows.map(r => r.id)).toEqual(['powder-7oh-81', 'cherry-30', 'mojito-15']);
  });

  // ── revenue ───────────────────────────────────────────────────────────────

  it('🔴 splits the order’s REAL subtotal, so the column sums to money taken', () => {
    // The order stores `items` and one `subtotal`; it does not store what each
    // line cost. Pricing lines from today's catalogue and summing them would
    // restate any order placed before a price change, and the product column
    // would then disagree with the revenue card directly above it.
    const rows = productSales([order({
      items: [{ id: 'cherry-30', qty: 1, pack: 10 }, { id: 'powder-7oh-81', qty: 1, pack: 10 }],
      subtotal: 130,
    })], CATALOG);
    expect(row(rows, 'cherry-30').revenue).toBeCloseTo(50, 2);
    expect(row(rows, 'powder-7oh-81').revenue).toBeCloseTo(80, 2);
    expect(rows.reduce((s, r) => s + r.revenue, 0)).toBeCloseTo(130, 2);
  });

  it('🔴 still sums to the subtotal after a price change', () => {
    // Same basket, but the store has since discounted everything. The SPLIT may
    // shift; the total must not, because that money was really taken.
    const cheaper = CATALOG.map(p => ({ ...p, salePercent: 30 }));
    const rows = productSales([order({
      items: [{ id: 'cherry-30', qty: 1, pack: 10 }, { id: 'powder-7oh-81', qty: 1, pack: 10 }],
      subtotal: 130,
    })], cheaper);
    expect(rows.reduce((s, r) => s + r.revenue, 0)).toBeCloseTo(130, 2);
  });

  it('gives an unpriceable line none of the subtotal, and keeps its own row', () => {
    // A product deleted from the catalogue cannot be priced, so guessing would
    // take revenue off the lines that CAN be priced. It still gets a row —
    // deleting a product must not erase the revenue it earned.
    const rows = productSales([order({
      items: [{ id: 'cherry-30', qty: 1, pack: 10 }, { id: 'gone-forever', qty: 1, pack: 1 }],
      subtotal: 50,
    })], CATALOG);
    expect(row(rows, 'cherry-30').revenue).toBeCloseTo(50, 2);
    expect(row(rows, 'gone-forever')).toMatchObject({ revenue: 0, orders: 1, active: false });
  });

  it('marks a retired product that still sold in the range', () => {
    const rows = productSales(
      [order({ items: [{ id: 'lime-30', qty: 1, pack: 1 }], subtotal: 5 })],
      [...CATALOG, { ...TAB, id: 'lime-30', name: 'Lime', active: false }],
    );
    expect(row(rows, 'lime-30').active).toBe(false);
    expect(row(rows, 'cherry-30').active).toBe(true);
  });

  // ── units ─────────────────────────────────────────────────────────────────

  it('🔴 counts a powder in GRAMS, not in tenths', () => {
    // `pack: 10` on a powder is one gram. Read raw it is "10", which makes a
    // single pouch outrank ten tablets and reports ten times what shipped —
    // the same tenfold misreading that printed "10-pack · 10 units" on the
    // admin's own packing screen.
    const rows = productSales(
      [order({ items: [{ id: 'powder-7oh-81', qty: 2, pack: 10 }], subtotal: 160 })],
      CATALOG,
    );
    expect(row(rows, 'powder-7oh-81')).toMatchObject({ units: 2, unitLabel: 'g' });
  });

  it('counts a tablet pack as its tablets', () => {
    const rows = productSales(
      [order({ items: [{ id: 'cherry-30', qty: 2, pack: 100 }], subtotal: 900 })],
      CATALOG,
    );
    expect(row(rows, 'cherry-30')).toMatchObject({ units: 200, unitLabel: 'units' });
  });

  it('unitsSold divides by the unit, and survives a malformed one', () => {
    expect(unitsSold(1, 5, { label: 'g', per: 10 })).toBe(0.5);
    expect(unitsSold(3, 1, undefined)).toBe(3);
    // A zero divisor is Infinity, which would render as a nonsense quantity.
    expect(unitsSold(1, 10, { label: 'g', per: 0 } as never)).toBe(10);
  });

  // ── orders, buyers, repeat ────────────────────────────────────────────────

  it('🔴 counts one ORDER even when a product appears on two lines', () => {
    // Two pack sizes of one product is one order containing it. Counting
    // lines would inflate every multi-size basket and make this column disagree
    // with the order count on the card above.
    const rows = productSales([order({
      items: [{ id: 'cherry-30', qty: 1, pack: 10 }, { id: 'cherry-30', qty: 1, pack: 1 }],
      subtotal: 55.25,
    })], CATALOG);
    expect(row(rows, 'cherry-30').orders).toBe(1);
    // Both lines still count toward what shipped.
    expect(row(rows, 'cherry-30').units).toBe(11);
  });

  it('🔴 a repeat buyer is a second ORDER, never a second pack', () => {
    // Three packs in one checkout is a big basket. Someone who came back next
    // month is a repeat customer, and only the second says the product is worth
    // keeping — which is the decision this column exists to inform.
    const big = productSales([order({
      items: [{ id: 'cherry-30', qty: 3, pack: 100 }], subtotal: 1350, email: 'a@example.com',
    })], CATALOG);
    expect(row(big, 'cherry-30')).toMatchObject({ buyers: 1, repeatBuyers: 0 });

    const back = productSales([
      order({ items: [{ id: 'cherry-30', qty: 1, pack: 10 }], subtotal: 50, email: 'a@example.com' }),
      order({ items: [{ id: 'cherry-30', qty: 1, pack: 10 }], subtotal: 50, email: 'a@example.com' }),
    ], CATALOG);
    expect(row(back, 'cherry-30')).toMatchObject({ buyers: 1, repeatBuyers: 1, orders: 2 });
  });

  it('⚠️ a guest checkout counts as an order but not as a buyer', () => {
    // Guests carry no normalised address, so two of them cannot be told apart.
    // Inventing an identity would report strangers as one person and
    // manufacture a repeat purchase that never happened.
    const rows = productSales([
      order({ items: [{ id: 'cherry-30', qty: 1, pack: 1 }], subtotal: 5.25 }),
      order({ items: [{ id: 'cherry-30', qty: 1, pack: 1 }], subtotal: 5.25, email: '' }),
    ], CATALOG);
    expect(row(rows, 'cherry-30')).toMatchObject({ orders: 2, buyers: 0, repeatBuyers: 0 });
  });

  it('treats one address in two casings as one customer', () => {
    const rows = productSales([
      order({ items: [{ id: 'cherry-30', qty: 1, pack: 1 }], subtotal: 5.25, email: 'BOB@example.com' }),
      order({ items: [{ id: 'cherry-30', qty: 1, pack: 1 }], subtotal: 5.25, email: 'bob@example.com' }),
    ], CATALOG);
    expect(row(rows, 'cherry-30')).toMatchObject({ buyers: 1, repeatBuyers: 1 });
  });

  it('repeatRate is 0 rather than NaN with no identifiable buyers', () => {
    // It is rendered as a percentage; NaN% on the screen reads as broken.
    expect(repeatRate({ buyers: 0, repeatBuyers: 0 } as never)).toBe(0);
    expect(repeatRate({ buyers: 4, repeatBuyers: 1 } as never)).toBe(0.25);
  });

  it('ignores an order with no items rather than throwing', () => {
    const rows = productSales([order({ items: null, subtotal: 40 }), order({ subtotal: 10 })], CATALOG);
    expect(rows.every(r => r.orders === 0)).toBe(true);
  });
});

describe('apportion', () => {
  it('splits in proportion and sums to the total', () => {
    const out = apportion([30, 10], 100);
    expect(out[0]).toBeCloseTo(75, 6);
    expect(out[1]).toBeCloseTo(25, 6);
  });

  it('⚠️ splits evenly when nothing can be priced, rather than dropping it', () => {
    // Zero would silently take real revenue out of the report. An even split is
    // visibly approximate and keeps the column honest about its own total.
    expect(apportion([0, 0], 90)).toEqual([45, 45]);
  });

  it('returns zeros for a zero or negative subtotal', () => {
    expect(apportion([5, 5], 0)).toEqual([0, 0]);
    expect(apportion([5, 5], -10)).toEqual([0, 0]);
    expect(apportion([], 50)).toEqual([]);
  });
});

// ── the wiring, which is where this can be silently wrong ───────────────────

describe('the report is fed the right rows', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const noComments = (s: string) =>
    s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  /**
   * The column list a table is read with.
   *
   * ⚠️ Anchored on `.select(`, not on the table name. Slicing from
   * `from('orders')` to the next `)` finds the close of `from('orders')`
   * itself — an empty window that matches nothing and fails against correct
   * code, which is exactly what the first draft of these two did. Slice to the
   * boundary you mean.
   */
  /*
   * ⚠️ Reads the select's FIRST ARGUMENT — the quoted column list — rather
   * than slicing to the next `)`. That earlier spelling broke the moment these
   * reads were paged, because `.select('…', { count: 'exact' })` puts a second
   * argument between the string and the closing paren: the last column came
   * back as `address'` and `{ count: 'exact' }` arrived as two more "columns",
   * so the guard failed against perfectly correct code. The property it pins
   * is unchanged; only the boundary moved.
   */
  const selectArg = (src: string, table: string) => {
    const at = src.indexOf(`from('${table}')`);
    expect(at, `no read of ${table} in the reports route`).toBeGreaterThan(-1);
    const m = /\.select\(\s*(['"])([\s\S]*?)\1/.exec(src.slice(at));
    expect(m, `no .select( after from('${table}')`).toBeTruthy();
    return m![2];
  };

  it('🔴 the route reads the catalogue WITHOUT the active filter', () => {
    // `getProducts()` filters to active, which would hide a SKU that sold in
    // the range and has since been switched off — and would seed the zero rows
    // from a shorter list than the owner sees in Products.
    const route = noComments(read('../app/api/admin/reports/route.ts'));
    expect(selectArg(route, 'products')).toBe('*');
    // The filter would be chained after the select, still inside the fetch
    // array — so the window is that statement, not the whole file.
    const fetches = route.slice(route.indexOf('Promise.all('), route.indexOf(']);'));
    const prods = fetches.slice(fetches.indexOf("from('products')"));
    expect(prods).not.toMatch(/active/);
  });

  it('🔴 the orders select names ONLY columns that exist on orders', () => {
    // 🔴 THIS TEST REPLACES ONE THAT ENCODED THE BUG. It required
    // `norm_email` in this select — a column `orders` does not have and no
    // migration adds. `coupon_redemptions` and `abandoned_carts` each carry
    // one, which is where the spelling came from. PostgREST refuses a select
    // naming an unknown column, so `data` came back null and the WHOLE Reports
    // tab rendered $0 with 0 orders: today, this week, this month, the chart
    // and both breakdowns. It looked exactly like a shop that had sold nothing.
    //
    // 🔑 So the guard is derived from the SCHEMA rather than from a list
    // written by hand beside the code it checks — a hand-written list is what
    // the previous version was, and it agreed with the mistake.
    const known = new Set<string>();
    // The base table.
    const base = read('../../supabase/schema.sql');
    const create = base.slice(base.indexOf('CREATE TABLE IF NOT EXISTS public.orders'));
    for (const m of create.slice(0, create.indexOf(');')).matchAll(/^\s{2}([a-z_]+)\s/gm)) {
      known.add(m[1]);
    }
    // Plus every column a migration adds, in either spelling of the statement.
    const dir = join(process.cwd(), 'supabase', 'migrations');
    const migrations = readdirSync(dir)
      .filter(f => f.endsWith('.sql'))
      .map(f => readFileSync(join(dir, f), 'utf8'))
      .join('\n');
    for (const m of migrations.matchAll(
      /alter\s+table\s+(?:public\.)?orders\s+add\s+column\s+(?:if\s+not\s+exists\s+)?([a-z_]+)/gi,
    )) known.add(m[1]);

    // The guard is only worth anything if it found a real schema.
    expect(known.has('order_number'), 'failed to parse the orders schema').toBe(true);
    expect(known.has('total')).toBe(true);
    // ...and it must NOT have picked up the sibling tables' column.
    expect(known.has('norm_email'), 'orders does not have norm_email').toBe(false);

    const route = noComments(read('../app/api/admin/reports/route.ts'));
    const cols = selectArg(route, 'orders')
      .split(',').map(s => s.trim()).filter(Boolean);
    expect(cols.length).toBeGreaterThan(3);
    for (const c of cols) {
      expect(known.has(c), `the reports route selects orders.${c}, which no migration creates`).toBe(true);
    }
    // And the one repeat buyers are actually counted on is still in the list —
    // drop it and every row reports 0 of 0 for ever, with nothing failing.
    expect(cols).toContain('email');
  });

  it('🔴 a failed read is an error, never a healthy zero', () => {
    // supabase-js returns `{ data: null, error }` rather than throwing, so an
    // unchecked failure falls through to `(res.data || [])` and every figure
    // computes off an empty array — a store still taking orders daily reports
    // having sold nothing, and nothing on screen says otherwise. That is what
    // hid the column bug above for a full day. Same rule as
    // `/api/cron/shipping-watch`: "0 of 0, all fine" from a broken query is a
    // clean bill of health nobody earned.
    const route = noComments(read('../app/api/admin/reports/route.ts'));
    expect(route).toMatch(/ordersRes\.error/);
    expect(route).toMatch(/productsRes\.error/);
    // It must refuse BEFORE anything is computed off the empty array, or the
    // check is decoration. `costMap` is the first thing built from the rows.
    const guard = route.indexOf('ordersRes.error');
    const firstUse = route.indexOf('costMap');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(firstUse);
    // And it must actually stop, not just log.
    const branch = route.slice(guard, firstUse);
    expect(branch).toMatch(/status:\s*500/);
    expect(branch).toMatch(/reportError\(\s*'admin\.reports\.read'/);
  });

  it('maps products through dbToProduct, not a second hand-written copy', () => {
    // `unit`, `sale_percent` and `sold_out_packs` have each been silently
    // dropped by a hand-written mapping before, and `unit` is exactly what
    // stops a powder being counted tenfold here.
    const route = noComments(read('../app/api/admin/reports/route.ts'));
    expect(route).toMatch(/dbToProduct/);
  });

  it('⚠️ productSales stays import-free apart from products.ts', () => {
    // The admin panel is a client component and renders this table. Same rule
    // as orderLine.ts / shippingRates.ts / fx.ts.
    const src = read('./productSales.ts');
    const imports = [...src.matchAll(/^import .*from '([^']+)'/gm)].map(m => m[1]);
    expect(imports).toEqual(['./products']);
    expect(src).not.toMatch(/from 'node:/);
  });

  it('the admin table never totals the units column', () => {
    // Powders sell by the gram and tablets by the tablet; one sum over both is
    // a number about nothing. The label travels per row instead.
    const panel = noComments(read('../app/admin/page.tsx'));
    const card = panel.slice(panel.indexOf('function ProductSalesCard'), panel.indexOf('function BreakdownCard'));
    expect(card).toMatch(/r\.unitLabel/);
    expect(card).not.toMatch(/reduce\([^)]*units/);
  });
});
