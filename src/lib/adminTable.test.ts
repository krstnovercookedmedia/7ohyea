import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * The wide admin tables collapse to stacked cards on a phone.
 *
 * Every way this breaks is silent. The grid is data-driven, the breakpoint is
 * CSS, and the failure is "the table is three screens wide again" — which
 * nobody sees on a desktop, which is where it is always looked at.
 */
const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const page = readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8');

/** Comments quote the very shapes these checks forbid. */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
const cssCode = noComments(css);
const pageCode = noComments(page);

/**
 * The body of the phone breakpoint that owns the card layout.
 *
 * ⚠️ Found by its CONTENT, not by being the first `@media (max-width: 760px)`
 * in the file — there is an unrelated one above it for `.overview-grid`, and
 * the first draft of this helper matched that instead and failed every
 * assertion against correct code.
 */
function phoneBlock(): string {
  let from = 0;
  for (;;) {
    const at = cssCode.indexOf('@media (max-width: 760px)', from);
    expect(at, 'a 760px breakpoint containing .admin-table').toBeGreaterThan(-1);
    const open = cssCode.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < cssCode.length; i++) {
      if (cssCode[i] === '{') depth++;
      else if (cssCode[i] === '}') {
        depth--;
        if (depth === 0) {
          const body = cssCode.slice(open, i + 1);
          if (body.includes('.admin-table')) return body;
          from = i + 1;
          break;
        }
      }
    }
  }
}

describe('the grid is reachable by a media query', () => {
  it('🔴 no admin table sets gridTemplateColumns or minWidth INLINE', () => {
    // The whole reason these tables were unusable on a phone. An inline style
    // outranks a media query, so while the grid lived in the JSX no breakpoint
    // could unpick it — Orders stayed 1314px wide on a 390px screen. This is
    // the same trap as `.buy-row`, `.nl-copy`, `.ship-countdown`, the pack
    // tiles, the shop-order arrows and `.product-rail`.
    // ⚠️ Scoped to the four WIDE tables, not to every inline grid in the
    // panel. What matters here is a grid pinned WIDER than a phone.
    // ⚠️ This note used to say the Overview and Reports card rows were "fine"
    // because they carry no `minWidth` and so shrink with the screen. They did
    // shrink — to ONE full-width card per row, because `auto-fit` collapses the
    // moment `2 × min + gap` exceeds the container. They are `.admin-stats`
    // now and `adminStats.test.ts` is their guard; rewritten here in the same
    // change, since a note that says a real defect is fine is worse than none.
    const TABLE_COLS = [
      'ORDER_COLS',
      "'1.2fr 0.8fr 0.8fr 0.8fr 1fr 1fr 0.9fr auto'",
      "'auto 2fr 1fr 1fr 1fr 0.8fr 0.8fr 1fr'",
      "'auto 1fr auto'",
    ];
    const offenders = TABLE_COLS.filter(c => pageCode.includes(`gridTemplateColumns: ${c}`));
    expect(offenders, `these belong in --at-cols, not inline:\n${offenders.join('\n')}`).toEqual([]);
    // …and they are still the column lists in use, so this cannot pass simply
    // because a table was deleted or its columns renamed out from under it.
    for (const c of TABLE_COLS.slice(1)) {
      expect(pageCode, `${c} should still be a tableVars() argument`).toContain(`tableVars(${c}`);
    }

    // The four table floors. A `minWidth: 1314` back in the JSX is the bug
    // returning in its original form.
    for (const w of [1314, 800, 700, 420]) {
      expect(pageCode, `minWidth: ${w} must be an --at-min`).not.toContain(`minWidth: ${w}`);
    }
  });

  it('passes the columns as a custom property instead', () => {
    expect(pageCode).toContain("'--at-cols': cols");
    expect(pageCode).toContain("'--at-min': `${minPx}px`");
    // All four tables go through the one helper, so none can be converted
    // half-way and look right on a desktop.
    for (const v of ['ORDER_TABLE_VARS', 'PROMO_TABLE_VARS', 'CUSTOMER_TABLE_VARS', 'SUBSCRIBER_TABLE_VARS']) {
      expect(pageCode, `${v} must come from tableVars()`).toMatch(new RegExp(`${v} = tableVars\\(`));
    }
  });

  it('and the stylesheet is what consumes them', () => {
    expect(cssCode).toMatch(/\.admin-table\s*\{[^}]*min-width:\s*var\(--at-min/);
    expect(cssCode).toMatch(/grid-template-columns:\s*var\(--at-cols\)/);
  });
});

describe('the phone layout', () => {
  const block = phoneBlock();

  it('🔴 releases the desktop minimum, or nothing else matters', () => {
    // Every other rule can be right and the table still 1314px wide.
    expect(block).toMatch(/\.admin-table\s*\{\s*min-width:\s*0/);
  });

  it('drops the header row, because the labels move onto the cells', () => {
    expect(block).toMatch(/\.admin-table-head\s*\{\s*display:\s*none/);
  });

  it('renders each cell label from its own data-l', () => {
    expect(block).toMatch(/\[data-l\]::before\s*\{[\s\S]*?content:\s*attr\(data-l\)/);
  });

  it('⚠️ hides a labelled cell that is EMPTY on this row', () => {
    // Otherwise the card shows a label with nothing after it, which reads as
    // data having gone missing rather than as a field this order does not use.
    expect(block).toMatch(/\[data-l\]:empty\s*\{\s*display:\s*none/);
  });

  it('🔴 stops the sideways scroller clipping once there is nothing to scroll', () => {
    // `overflow: auto` with no overflow still clips — a dropdown or a focus
    // ring inside a row would be cut at the card edge with no way to reveal it.
    expect(block).toMatch(/\.admin-table-wrap\s*\{\s*overflow:\s*visible/);
  });

  it('lets values wrap instead of truncating', () => {
    // Truncation is a desktop device: it exists because the column is narrow.
    // On a card as wide as the screen, an ellipsed customer name or tracking
    // number is losing the one thing the row is read for.
    expect(block).toMatch(/white-space:\s*normal\s*!important/);
  });
});

describe('what the cards are allowed to leave out', () => {
  it('⚠️ hides the money BREAKDOWN only, never the total or the statuses', () => {
    const block = phoneBlock();
    expect(block).toMatch(/\.admin-td-detail\s*\{\s*display:\s*none/);
    // The five that may be dropped are reachable in one tap through the row's
    // own expander. Total, payment and fulfilment are what the table is read
    // FOR and must stay on the card — asserted by their labels being present.
    for (const l of ['Total', 'Payment', 'Fulfilment', 'Customer', 'Date']) {
      expect(pageCode, `the phone card must keep ${l}`).toContain(`data-l="${l}"`);
    }
    // …and the breakdown really is marked as droppable, or nothing is hidden
    // and the card is thirteen lines long.
    expect(pageCode).toContain('<MoneyCell v={o.subtotal} detail />');
    expect(pageCode).toContain('<MoneyCell v={o.shipping} detail />');
    expect(pageCode).toContain('<MoneyCell v={o.tax} detail />');
  });

  it('🔴 keeps the expander, which is what makes hiding them honest', () => {
    // Dropping the breakdown is only defensible because one tap shows all of
    // it. Remove the disclosure and the phone card becomes a lossy view.
    expect(pageCode).toContain('aria-expanded={open}');
    expect(pageCode).toContain('toggleOrder(o.id)');
  });
});

describe('cells cannot set display inline', () => {
  it('🔴 the two that used to are now classes', () => {
    // An inline `display` beats the phone rule, so such a cell keeps its
    // desktop layout inside the card and its label never renders — the same
    // failure as the grid itself, one level down.
    expect(pageCode).toContain('admin-td-fulfil');
    expect(pageCode).toContain('admin-td-actions');
    expect(cssCode).toMatch(/\.admin-td-fulfil\s*\{[^}]*display:\s*flex/);
    expect(cssCode).toMatch(/\.admin-td-actions\s*\{[^}]*display:\s*flex/);
    // The fulfilment cell's old inline form, verbatim — the mutation this
    // check exists to catch.
    expect(pageCode).not.toContain("display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 3");
  });

  it('⚠️ the payment badge is WRAPPED, not labelled directly', () => {
    // `Badge` is `display: inline-block`, which beats the phone rule, so a
    // `::before` on it renders the label INSIDE the coloured pill.
    expect(pageCode).toContain('<span data-l="Payment"><Badge s={o.payment_status} type="payment" /></span>');
  });
});
