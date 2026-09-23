// Do the wide admin tables actually fit a phone?
//
// 🔴 The trap this script exists to avoid: with no Supabase here, an unstubbed
// run renders EMPTY tabs and every overflow check passes. A first attempt at
// this reported "no overflow anywhere" while Orders was still 1314px wide. So
// every table is stubbed with a row, and the script FAILS if the row it is
// measuring never rendered.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;
const WIDTHS = [320, 390, 768, 1280];

const ORDER = { id: 1, order_number: 'ORD-TEST0001', created_at: '2026-09-22T23:10:00Z',
  name: 'Alexandra Featherstonehaugh', email: 'alexandra.featherstonehaugh@example.com',
  subtotal: 200, shipping: 25, tax: 13.13, total: 238.13, payment_status: 'pending',
  fulfillment_status: 'unfulfilled', payment_method: 'card', source: 'google', medium: 'cpc',
  items: [{ id: 'berry-cherry-15', qty: 1, pack: 100 }],
  address: { street: '123 Main St', city: 'Nanaimo', province: 'BC', postal: 'V9T 5V3', phone: '2505550134' } };

const TABLES = [
  { tab: 'orders', marker: 'ORD-TEST0001', routes: { '/api/orders': { orders: [ORDER] } } },
  { tab: 'promotions', marker: 'WELCOME10', routes: { '/api/admin/discount-codes': { codes: [{ id: 'd1', code: 'WELCOME10', type: 'percent', value: 10, uses_count: 3, max_uses: 100, active: true, created_at: '2026-09-01T00:00:00Z', starts_at: null, expires_at: null }] } } },
  { tab: 'subscribers', marker: 'someone@example.com', routes: { '/api/admin/subscribers': { subscribers: [{ email: 'someone@example.com', subscribed_at: '2026-09-01T00:00:00Z' }], total: 1, week: 0, month: 0 } } },
  { tab: 'customers', marker: 'Jordan Marchetti', routes: { '/api/admin/customers': { customers: [{ email: 'jordan@example.com', name: 'Jordan Marchetti', joinedAt: '2026-08-01T00:00:00Z', lastSignIn: null, orderCount: 4, totalSpent: 512.4, loyaltyPoints: 12, hasAccount: true }] } } },
];

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  let bad = 0;
  for (const W of WIDTHS) {
    const page = await b.newPage({ viewport: { width: W, height: 844 }, isMobile: W < 700, hasTouch: W < 700 });
    await page.addInitScript(() => {
      sessionStorage.setItem('7oh_admin_key', 'x');
      sessionStorage.setItem('7oh_admin_owner', '1');
      sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['overview','orders','messages','customers','products','promotions','reviews','blog','emails','campaigns','reports','subscribers','loyalty','users']));
    });
    console.log(`\n${'='.repeat(58)}\n  ${W}px\n${'='.repeat(58)}`);
    for (const t of TABLES) {
      await page.unrouteAll();
      await page.route('**/api/**', r => {
        const u = r.request().url();
        const hit = Object.keys(t.routes).find(k => u.includes(k));
        return r.fulfill({ json: hit ? t.routes[hit] : {} });
      });
      await page.goto(`http://localhost:${PORT}/admin#${t.tab}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(900);

      const m = await page.evaluate(({ vw, marker }) => {
        const row = document.querySelector('.admin-table-row');
        if (!row) return { rendered: false, reason: 'no .admin-table-row' };
        if (!document.body.innerText.includes(marker)) return { rendered: false, reason: 'marker absent' };
        const table = document.querySelector('.admin-table');
        const wrap = document.querySelector('.admin-table-wrap');
        let over = 0, who = '';
        for (const el of row.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0) continue;
          const o = Math.round(r.right - vw);
          if (o > over) { over = o; who = (el.className || el.tagName).toString().slice(0, 28); }
        }
        const labels = [...row.children]
          .filter(c => c.getAttribute('data-l') && getComputedStyle(c).display !== 'none')
          .map(c => c.getAttribute('data-l'));
        return {
          rendered: true,
          tableW: Math.round(table.getBoundingClientRect().width),
          sideScroll: Math.max(0, wrap.scrollWidth - wrap.clientWidth),
          rowH: Math.round(row.getBoundingClientRect().height),
          over, who,
          headShown: getComputedStyle(document.querySelector('.admin-table-head')).display !== 'none',
          labels,
        };
      }, { vw: W, marker: t.marker });

      if (!m.rendered) { console.log(`  ${t.tab.padEnd(12)} ⚠️  NOT MEASURED — ${m.reason}`); bad++; continue; }
      const fits = m.sideScroll === 0 && m.over <= 0;
      console.log(
        `  ${t.tab.padEnd(12)} table ${String(m.tableW + 'px').padEnd(8)} sideways ${String(m.sideScroll + 'px').padEnd(7)}` +
        ` row ${String(m.rowH + 'px').padEnd(7)} head ${m.headShown ? 'shown ' : 'hidden'} ${W >= 700 ? '(desktop)' : fits ? '✓' : '✗ ' + m.over + 'px ' + m.who}`);
      if (W < 700) console.log(`  ${''.padEnd(12)} labels: ${m.labels.join(' · ') || '(none)'}`);
      if (!fits && W < 700) bad++;
    }
    await page.close();
  }
  console.log(bad ? `\n✗ ${bad} problem(s)` : '\n✓ every table fits at every phone width');
  await b.close();
  process.exit(bad ? 1 : 0);
})();
