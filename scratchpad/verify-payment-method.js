// Can you tell an e-Transfer order from a card one in /admin → Orders?
//
// Owner via Kristine, 2026-10-29: "make the etransfer orders a bit different
// color than the credit card orders".
//
// 🔴 The trap this inherits from `verify-admin-mobile.js`: with no Supabase
// here an unstubbed run renders an EMPTY Orders tab, and every colour check
// passes vacuously. Three orders are stubbed, one per method, and the script
// FAILS if the rows it is measuring never rendered.
//
// 🔑 What only a browser can answer here: whether the phone's `::before` label
// lands OUTSIDE the coloured pill. The chip is `display: inline-block`, which
// beats the phone rule — so a `data-l` on the chip itself would print "METHOD"
// inside the pill, and no static check sees that.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;
const WIDTHS = [390, 1440];

const base = {
  created_at: '2026-10-28T23:10:00Z', subtotal: 200, shipping: 25, tax: 13.13, total: 238.13,
  payment_status: 'pending', fulfillment_status: 'unfulfilled', source: 'google', medium: 'cpc',
  items: [{ id: 'berry-cherry-15', qty: 1, pack: 100 }],
  address: { street: '123 Main St', city: 'Nanaimo', province: 'BC', postal: 'V9T 5V3', phone: '2505550134' },
};
const ORDERS = [
  { ...base, id: 1, order_number: 'ORD-CARD0001', name: 'Alexandra Featherstonehaugh', email: 'a@example.com', payment_method: 'card' },
  { ...base, id: 2, order_number: 'ORD-ETRA0002', name: 'Jordan Marchetti', email: 'b@example.com', payment_method: 'etransfer' },
  { ...base, id: 3, order_number: 'ORD-CRYP0003', name: 'Sam Okonkwo', email: 'c@example.com', payment_method: 'crypto' },
  // A value this display map does not know. It must be PRINTED, not filed under
  // Card — the one method that needs no attention from anybody.
  { ...base, id: 4, order_number: 'ORD-LEGA0004', name: 'Pat Nguyen', email: 'd@example.com', payment_method: 'stripe' },
];

let fails = 0;
const ok = (c, msg, extra = '') => { console.log(`  ${c ? '✓' : '✗'} ${msg}${extra ? ' — ' + extra : ''}`); if (!c) fails++; };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  for (const W of WIDTHS) {
    const page = await b.newPage({ viewport: { width: W, height: 900 }, isMobile: W < 700, hasTouch: W < 700 });
    await page.addInitScript(() => {
      sessionStorage.setItem('7oh_admin_key', 'x');
      sessionStorage.setItem('7oh_admin_owner', '1');
      sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['overview', 'orders']));
    });
    await page.route('**/api/**', r =>
      r.fulfill({ json: r.request().url().includes('/api/orders') ? { orders: ORDERS } : {} }));
    await page.goto(`http://localhost:${PORT}/admin#orders`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);

    console.log(`\n${'='.repeat(60)}\n  ${W}px\n${'='.repeat(60)}`);

    const m = await page.evaluate(vw => {
      const rows = [...document.querySelectorAll('.admin-table-row')];
      if (!rows.length) return { rendered: false };
      const out = [];
      for (const row of rows) {
        const num = row.innerText.match(/ORD-[A-Z0-9]+/)?.[0] || '?';
        // The Method grid item, found by its label rather than by index — the
        // column order is not this script's business.
        const cell = row.querySelector('[data-l="Method"]');
        if (!cell) { out.push({ num, missing: true }); continue; }
        const pill = cell.firstElementChild;
        if (!pill) { out.push({ num, noPill: true }); continue; }
        const cs = getComputedStyle(pill);
        const r = pill.getBoundingClientRect();
        const cr = cell.getBoundingClientRect();
        const before = getComputedStyle(cell, '::before');
        out.push({
          num,
          label: pill.innerText.trim(),
          bg: cs.backgroundColor,
          color: cs.color,
          transform: cs.textTransform,
          font: cs.fontFamily.split(',')[0].replace(/["']/g, ''),
          // Does the pill's own text carry the column label? It must not.
          pillText: pill.innerText.trim(),
          // The phone label, which must come from the WRAPPER.
          beforeOn: before.content && before.content !== 'none' ? before.content.replace(/"/g, '') : '',
          // Clipped? scrollWidth over clientWidth is the only thing that says so.
          clipped: Math.max(0, pill.scrollWidth - pill.clientWidth),
          overflowRight: Math.round(Math.max(r.right, cr.right) - vw),
        });
      }
      const row = rows[0];
      const wrap = document.querySelector('.admin-table-wrap');
      let over = 0;
      for (const el of row.querySelectorAll('*')) {
        const q = el.getBoundingClientRect();
        if (q.width === 0) continue;
        over = Math.max(over, Math.round(q.right - vw));
      }
      return {
        rendered: true, out,
        sideScroll: Math.max(0, wrap.scrollWidth - wrap.clientWidth),
        rowOver: over,
        doc: Math.max(0, document.documentElement.scrollWidth - vw),
      };
    }, W);

    if (!m.rendered) { ok(false, 'rows rendered at all'); continue; }
    ok(m.out.length === ORDERS.length, `all ${ORDERS.length} orders rendered`, `${m.out.length} rows`);

    for (const r of m.out) {
      if (r.missing) { ok(false, `${r.num}: Method cell present`); continue; }
      if (r.noPill) { ok(false, `${r.num}: chip rendered`); continue; }
      console.log(`  · ${r.num.padEnd(14)} "${r.label}"  bg ${r.bg}  fg ${r.color}  ${r.transform}/${r.font}`
        + (r.beforeOn ? `  label::before "${r.beforeOn}"` : ''));
      ok(r.clipped === 0, `${r.num}: chip is not clipped`, `${r.clipped}px over`);
      ok(!/METHOD/i.test(r.pillText), `${r.num}: the column label is not inside the pill`, r.pillText);
      ok(r.transform !== 'uppercase', `${r.num}: not uppercase (a Badge is)`, r.transform);
    }

    const by = Object.fromEntries(m.out.filter(r => r.label).map(r => [r.num, r]));
    const card = by['ORD-CARD0001'], et = by['ORD-ETRA0002'], cr = by['ORD-CRYP0003'], legacy = by['ORD-LEGA0004'];
    if (card && et && cr) {
      ok(et.bg !== card.bg && et.color !== card.color, 'e-Transfer is a different colour from Card', `${et.bg} vs ${card.bg}`);
      ok(cr.bg !== et.bg && cr.color !== et.color, 'Crypto is a different colour from e-Transfer', `${cr.bg} vs ${et.bg}`);
      ok(et.label === 'e-Transfer' && card.label === 'Card' && cr.label === 'Crypto', 'each chip reads its own method');
    } else ok(false, 'all three known methods measured');
    if (legacy) ok(legacy.label === 'Stripe', 'an unknown method is printed, not filed under Card', legacy.label);

    if (W < 700) {
      ok(m.out.every(r => /METHOD/i.test(r.beforeOn || '')), 'the phone card labels the row from the wrapper');
      ok(m.sideScroll === 0 && m.rowOver <= 0, 'the card does not overflow the phone', `scroll ${m.sideScroll}px, row ${m.rowOver}px`);
    } else {
      ok(m.out.every(r => !r.beforeOn), 'no phantom label on desktop');
    }
    ok(m.doc === 0, 'no horizontal page overflow', `${m.doc}px`);
    await page.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : '\nAll checks passed');
  process.exit(fails ? 1 : 0);
})();
