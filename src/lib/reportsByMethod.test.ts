// Reports → "By payment method".
//
// Andrew, 2026-11-20: "we need to add the ability to see how much was spent on
// credit card / and how much was e transfer".
//
// 🔴 THE FAILURE THIS GUARDS IS SILENT, which is the whole reason it is a test
// rather than a note. If `payment_method` is ever dropped from the route's
// select, `paymentMethodChip(undefined)` answers '—' for EVERY order — so the
// card still renders, still totals to the right revenue, and shows one row
// labelled "—" holding all of it. That reads as a store with one odd payment
// method, not as a broken query. Nothing else in the suite would notice.
//
// ⚠️ The sibling risk is already covered elsewhere and is NOT re-checked here:
// `productSales.test.ts` derives the schema's real columns and fails if this
// select names one that does not exist.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { paymentMethodChip } from './paymentMethod';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const ROUTE = 'src/app/api/admin/reports/route.ts';
const PANEL = 'src/app/admin/page.tsx';

describe('the reports route asks for the column it groups on', () => {
  const route = noComments(read(ROUTE));

  it('🔴 selects payment_method from orders', () => {
    // Dropped, every order groups under '—' and the card looks plausible.
    const select = /\.select\(\s*'([^']*)'/.exec(route);
    expect(select, 'no .select( found on the orders read').toBeTruthy();
    expect(select![1].split(',').map(s => s.trim())).toContain('payment_method');
  });

  it('groups by the SHARED label map, never a second one', () => {
    // Two copies drift on whether it is "e-Transfer" or "E-transfer", and the
    // one that matters is whichever screen the owner is looking at. The Orders
    // table already renders these names from `paymentMethodChip`.
    expect(route).toMatch(/breakdown\(\s*o\s*=>\s*paymentMethodChip\(o\.payment_method\)\.label\s*\)/);
    expect(route).toMatch(/from '@\/lib\/paymentMethod'/);
  });

  it('returns byMethod to the panel', () => {
    expect(route).toMatch(/\bbyMethod\b[\s\S]{0,200}?NextResponse\.json|NextResponse\.json\([\s\S]{0,300}?\bbyMethod\b/);
  });

  it('🔴 counts PAID orders only, like every other figure on the screen', () => {
    // This is what makes "how much was spent" true rather than "how much was
    // ordered" — the store places every order pending and marks it paid when
    // the money lands. Lose this filter and an abandoned Square tab becomes
    // card revenue.
    expect(route).toMatch(/\.eq\('payment_status',\s*'paid'\)/);
  });
});

describe('the panel renders it', () => {
  const panel = noComments(read(PANEL));

  it('draws a payment-method breakdown card', () => {
    expect(panel).toMatch(/<BreakdownCard\s+title="By payment method"/);
  });

  it('says the figure is money received, not money ordered', () => {
    // Without this the card sits beside "Pending payment" on Overview and the
    // two look like they should reconcile. They are opposite sets.
    const card = /<BreakdownCard\s+title="By payment method"[^>]*>/.exec(panel);
    expect(card, 'no payment-method card found').toBeTruthy();
    expect(card![0]).toMatch(/caption="[^"]*paid orders only[^"]*"/i);
  });

  it('🔴 opts out of the capitalize that would render "E-Transfer"', () => {
    // The row name is `textTransform: capitalize` for By source's raw keys
    // (`direct` → `Direct`). Applied here it mangles the display-cased label
    // from the shared map, so /admin → Orders shows "e-Transfer" and Reports
    // shows "E-Transfer" — the disagreement `paymentMethod.ts` exists to stop.
    // Only a browser could see this; the string in the payload is correct.
    const card = /<BreakdownCard\s+title="By payment method"[^>]*>/.exec(panel);
    expect(card, 'no payment-method card found').toBeTruthy();
    expect(card![0]).toMatch(/\bpreserveCase\b/);
  });

  it('leaves By source and By location capitalised', () => {
    // `direct` must still render as `Direct`. The opt-out defaults off so the
    // other two cards are byte-identical to before this change.
    for (const title of ['By source', 'By location']) {
      const card = new RegExp(`<BreakdownCard\\s+title="${title}"[^>]*>`).exec(panel);
      expect(card, `no ${title} card found`).toBeTruthy();
      expect(card![0]).not.toMatch(/\bpreserveCase\b/);
    }
    expect(panel).toMatch(/preserveCase\s*=\s*false/);
    expect(panel).toMatch(/textTransform:\s*preserveCase\s*\?\s*'none'\s*:\s*'capitalize'/);
  });

  it('normalises byMethod so a missing key cannot throw in render', () => {
    // A 200 whose payload lacks the key used to blank the WHOLE admin page —
    // the panel is one client component. Reports already normalises the other
    // three arrays where the state is set; this one joins them.
    expect(panel).toMatch(/byMethod:\s*d\.byMethod\s*\?\?\s*\[\]/);
  });

  it('exports it in the CSV beside the other breakdowns', () => {
    expect(panel).toMatch(/'By payment method',\s*'Revenue',\s*'Profit',\s*'Orders'/);
    expect(panel).toMatch(/for \(const r of data\.byMethod\)/);
  });

  it('🔴 does NOT reuse .overview-grid for three cards', () => {
    // It is `1.4fr 1fr` and shared with the Overview tab: a third card orphans
    // one onto its own row, and widening the shared class moves Overview too.
    const row = /<div className="report-breaks"[\s\S]*?<\/div>/.exec(panel);
    expect(row, 'the breakdown row is not using .report-breaks').toBeTruthy();
    expect(row![0]).toMatch(/title="By source"/);
    expect(row![0]).toMatch(/title="By payment method"/);
    expect(row![0]).toMatch(/title="By location"/);
  });
});

describe('.report-breaks can shrink', () => {
  const css = read('src/app/globals.css');

  it('🔴 uses minmax(0, 1fr), not a bare 1fr', () => {
    // A bare `1fr` is `minmax(auto, 1fr)` and will not go below the card's
    // min-content width — the trap `.shop-grid`, `.grid-cart-layout` and
    // `.grid-2col-product` each paid for by painting past the screen edge.
    const rule = /\.report-breaks\s*\{[^}]*\}/.exec(css);
    expect(rule, '.report-breaks is not defined').toBeTruthy();
    expect(rule![0]).toMatch(/minmax\(0,\s*1fr\)/);
    expect(rule![0]).not.toMatch(/repeat\(\s*\d+\s*,\s*1fr\s*\)/);
  });

  it('collapses to one column on a phone', () => {
    expect(css).toMatch(/@media \(max-width: 760px\) \{ \.report-breaks \{ grid-template-columns: minmax\(0, 1fr\); \} \}/);
  });
});

describe('the label map itself', () => {
  it('names the two methods Andrew asked about', () => {
    expect(paymentMethodChip('card').label).toBe('Card');
    expect(paymentMethodChip('etransfer').label).toBe('e-Transfer');
  });

  it('🔴 prints an unknown method instead of filing it under Card', () => {
    // A legacy `stripe` row must be its own line, not quietly added to the one
    // method nobody checks.
    expect(paymentMethodChip('stripe').label).toBe('Stripe');
    expect(paymentMethodChip('').label).toBe('—');
  });
});
