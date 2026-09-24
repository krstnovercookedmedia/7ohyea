// Do the stat cards above each admin table fit a phone two-up, like Overview?
//
// Owner, 2026-09-24, from five photographs of the live admin: "It should look
// like overview". Orders / Customers / Subscribers / Reports each stacked ONE
// full-width card per row, so the table itself was several screens down.
//
// 🔴 The trap every browser check in this repo has hit: with no Supabase here
// an unstubbed run renders EMPTY tabs, the stat row renders with zeroes or not
// at all, and every reading is vacuous. So each tab is stubbed, and the script
// FAILS if the `.admin-stats` row it is measuring never appeared.
//
// What it reports per tab and width: how many COLUMNS the row really resolved
// to (read off the cards' x positions, never off the CSS, since auto-fit's
// answer depends on the container), the card box, and how far down the page
// the first thing AFTER the row starts — which is the number the complaint was
// actually about.
//
//   PORT=3123 PW_CHROMIUM_PATH=… node scratchpad/measure-admin-stats.js
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;
const WIDTHS = [320, 390, 768, 1024, 1280];

const ORDER = { id: 1, order_number: 'ORD-TEST0001', created_at: '2026-09-22T23:10:00Z',
  name: 'Alexandra Featherstonehaugh', email: 'alexandra@example.com',
  subtotal: 200, shipping: 25, tax: 13.13, total: 238.13, payment_status: 'pending',
  fulfillment_status: 'unfulfilled', payment_method: 'card', source: 'google',
  items: [{ id: 'berry-cherry-15', qty: 1, pack: 100 }],
  address: { street: '123 Main St', city: 'Nanaimo', province: 'BC', postal: 'V9T 5V3', phone: '2505550134' } };

// What these three used to be: the storefront's `.grid-4col-gap16`, whose
// ladder is 4 → 2 at ≤1024 → 1 at ≤480. The last step is the one that put a
// single ~200px card per row on a phone.
const FOUR_COL = { old: w => (w <= 480 ? '1fr' : w <= 1024 ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)'), oldGap: 16 };

const TABS = [
  // ⚠️ The key names have to be the REAL ones. `money(data.revenueToday)` on a
  // payload without it throws, the section's ErrorBoundary catches it, and the
  // tab renders "This section couldn't load" — which reads exactly like the
  // change under test having broken Overview.
  { tab: 'overview', cards: 4, old: () => 'repeat(auto-fit, minmax(160px, 1fr))', oldGap: 14, routes: { '/api/admin/overview': { revenueToday: 191.4, paidToday: 1, ordersToday: 2, pending: 1, pendingValue: 238.13, activeChats: 0, recentOrders: [], recentChats: [] } } },
  { tab: 'orders', cards: 4, ...FOUR_COL, routes: { '/api/orders': { orders: [ORDER] } } },
  { tab: 'customers', cards: 4, ...FOUR_COL, routes: { '/api/admin/customers': { customers: [{ email: 'jordan@example.com', name: 'Jordan Marchetti', joinedAt: '2026-08-01T00:00:00Z', lastSignIn: null, orderCount: 4, totalSpent: 512.4, loyaltyPoints: 12, hasAccount: true }] } } },
  { tab: 'subscribers', cards: 3, ...FOUR_COL, routes: { '/api/admin/subscribers': { subscribers: [{ email: 'someone@example.com', subscribed_at: '2026-09-01T00:00:00Z' }], total: 1, week: 0, month: 0 } } },
  { tab: 'reports', cards: 3, old: () => 'repeat(auto-fit, minmax(200px, 1fr))', oldGap: 14, routes: { '/api/admin/reports': { period: 'day', series: [], bySource: [], byPlace: [], today: { revenue: 191, profit: 91, orders: 2 }, week: { revenue: 800, profit: 300, orders: 9 }, month: { revenue: 3200, profit: 1100, orders: 38 }, costsSet: false } } },
];

let bad = 0;
const flag = (ok, msg) => { if (!ok) bad++; return ok ? ' ' : '✗'; };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  for (const W of WIDTHS) {
    const page = await b.newPage({ viewport: { width: W, height: 844 }, isMobile: W < 700, hasTouch: W < 700 });
    await page.addInitScript(() => {
      sessionStorage.setItem('7oh_admin_key', 'x');
      sessionStorage.setItem('7oh_admin_owner', '1');
      sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['overview','orders','messages','customers','products','promotions','reviews','blog','emails','campaigns','reports','subscribers','loyalty','users']));
    });
    console.log(`\n${'='.repeat(64)}\n  ${W}px\n${'='.repeat(64)}`);
    for (const t of TABS) {
      await page.unrouteAll();
      await page.route('**/api/**', r => {
        const u = r.request().url();
        const hit = Object.keys(t.routes).find(k => u.includes(k));
        return r.fulfill({ json: hit ? t.routes[hit] : {} });
      });
      // about:blank first — navigating to the same url-with-hash is a fragment
      // navigation, so React never remounts and the previous tab's DOM stays.
      await page.goto('about:blank');
      await page.goto(`http://localhost:${PORT}/admin#${t.tab}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1100);

      const m = await page.evaluate(() => {
        const row = document.querySelector('.admin-stats');
        if (!row) return { rendered: false };
        const kids = [...row.children].filter(k => k.getBoundingClientRect().width > 0);
        if (!kids.length) return { rendered: false };
        // Columns read off the geometry, not the CSS: auto-fit's answer depends
        // on the container, so the declaration cannot tell you what happened.
        const xs = [...new Set(kids.map(k => Math.round(k.getBoundingClientRect().x)))];
        const first = kids[0].getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        const after = row.nextElementSibling?.getBoundingClientRect();
        let over = 0;
        for (const k of kids) over = Math.max(over, Math.round(k.getBoundingClientRect().right - innerWidth));
        return { rendered: true, n: kids.length, cols: xs.length,
          cardW: Math.round(first.width), cardH: Math.round(first.height),
          rowH: Math.round(rowRect.height), afterY: after ? Math.round(after.y + scrollY) : null, over };
      });

      if (!m.rendered) { console.log(`  ✗ ${t.tab.padEnd(12)} .admin-stats never rendered — nothing measurable`); bad++; continue; }

      // What the row did BEFORE, measured rather than reasoned about: the old
      // template is injected over `.admin-stats` in the same page load, the way
      // `timer-candidates.js` compares crops. Nothing is rebuilt between the
      // two readings, so the difference is the change and nothing else.
      const before = await page.evaluate(({ cols, gap }) => {
        const s = document.createElement('style');
        s.textContent = `.admin-stats{grid-template-columns:${cols} !important;gap:${gap}px !important}`;
        document.head.appendChild(s);
        const row = document.querySelector('.admin-stats');
        const kids = [...row.children].filter(k => k.getBoundingClientRect().width > 0);
        const xs = [...new Set(kids.map(k => Math.round(k.getBoundingClientRect().x)))];
        const after = row.nextElementSibling?.getBoundingClientRect();
        const out = { cols: xs.length, afterY: after ? Math.round(after.y + scrollY) : null };
        s.remove();
        return out;
      }, { cols: t.old(W), gap: t.oldGap });
      const wantCols = W <= 760 ? Math.min(2, m.n) : null;
      const colsOk = wantCols === null || m.cols === wantCols;
      const moved = before.afterY !== null && m.afterY !== null ? before.afterY - m.afterY : 0;
      console.log(`  ${flag(colsOk)} ${t.tab.padEnd(12)} ${m.n} cards in ${m.cols} column(s)`
        + `  card ${m.cardW}×${m.cardH}  row ${String(m.rowH).padStart(3)}px`
        + `  next thing at y=${m.afterY}`
        + `  (was ${before.cols} col, y=${before.afterY}${moved ? `, ${moved > 0 ? '−' : '+'}${Math.abs(moved)}px` : ', unchanged'})`
        + (m.over > 0 ? `  ⚠ overflows by ${m.over}px` : ''));
      if (!colsOk) console.log(`       expected ${wantCols} columns on a phone`);
      if (m.over > 0) bad++;
      if (m.cards !== undefined && m.n !== t.cards) console.log(`       (expected ${t.cards} cards, got ${m.n})`);
    }
    await page.close();
  }
  console.log(bad ? `\n✗ ${bad} problem(s)` : '\n✓ every stat row is two-up on a phone and nothing overflows');
  await b.close();
  process.exit(bad ? 1 : 0);
})();
