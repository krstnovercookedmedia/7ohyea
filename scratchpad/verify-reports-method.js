// Reports → "By payment method" (Andrew, 2026-11-20).
//
// Reads the RENDERED card: the rows, the figures, and whether the three-card
// row overflows at each width. A static test cannot see any of that — the
// `.report-breaks` grid is new and the cards carry bars, which is exactly the
// shape that painted past the screen edge in `.shop-grid` and
// `.grid-cart-layout`.
//
//   npm run build
//   npx next start -p 3301 &
//   PORT=3301 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium node scratchpad/verify-reports-method.js
//
// ⚠️ Three traps, each of which reads as the feature being broken:
//  1. The panel reads its session from **sessionStorage**, and the key alone is
//     not enough — without `perms` the sidebar renders empty and no tab mounts.
//  2. Playwright tries the **last-registered** route first, so the
//     `**/api/admin/**` catch-all must go in BEFORE the specific stub.
//  3. `.report-breaks` columns still compute to the declared track list even
//     where the phone rule has switched the element to one column, so read
//     `getBoundingClientRect()` on the CARDS, not `grid-template-columns`.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3301;

let bad = 0;
const ok = (good, label, detail) => {
  console.log(`  ${good ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!good) bad++;
};

// Shaped like the real payload. Card is the biggest earner, e-Transfer second,
// and `Stripe` is in deliberately: a legacy row must show as its own line
// rather than being folded into Card.
const REPORTS = {
  period: 'day', costsSet: false, custom: false,
  series: [{ key: '2026-11-19', label: 'Nov 19', revenue: 900, profit: 0, orders: 7 }],
  bySource: [{ name: 'direct', revenue: 900, profit: 0, orders: 7 }],
  byPlace: [{ name: 'BC', revenue: 900, profit: 0, orders: 7 }],
  byMethod: [
    { name: 'Card', revenue: 612.5, profit: 0, orders: 4 },
    { name: 'e-Transfer', revenue: 241.25, profit: 0, orders: 2 },
    { name: 'Stripe', revenue: 46.25, profit: 0, orders: 1 },
  ],
  byProduct: [],
  rangeTotal: { revenue: 900, profit: 0, orders: 7 },
  today: { revenue: 900, profit: 0, orders: 7 },
  week: { revenue: 900, profit: 0, orders: 7 },
  month: { revenue: 900, profit: 0, orders: 7 },
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || '/opt/pw-browsers/chromium' });

  for (const [label, width] of [['desktop', 1440], ['tablet', 900], ['phone', 390]]) {
    const page = await b.newPage({ viewport: { width, height: 1000 } });
    // ⚠️ Catch-all FIRST — Playwright tries the LAST-registered route first.
    await page.route('**/api/admin/**', r =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await page.route('**/api/admin/reports**', r =>
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(REPORTS) }));
    await page.addInitScript(() => {
      try {
        sessionStorage.setItem('7oh_admin_key', 'x');
        sessionStorage.setItem('7oh_admin_owner', '1');
        sessionStorage.setItem('7oh_admin_perms', JSON.stringify([
          'overview', 'orders', 'messages', 'customers', 'products', 'promotions',
          'reviews', 'blog', 'emails', 'campaigns', 'reports', 'subscribers',
          'loyalty', 'users',
        ]));
      } catch { /* private mode */ }
    });
    await page.goto('about:blank');
    await page.goto(`http://127.0.0.1:${PORT}/admin#reports`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=By payment method', { timeout: 20000 });
    await page.waitForTimeout(400);

    console.log(`\n${label} ${width}px`);

    const m = await page.evaluate(() => {
      const row = document.querySelector('.report-breaks');
      const cards = row ? [...row.children] : [];
      const titles = cards.map(c => (c.querySelector('h3')?.textContent || '').trim());
      const idx = titles.indexOf('By payment method');
      const card = idx >= 0 ? cards[idx] : null;
      // 🔴 Read the CARDS' own right edges, not the grid's computed template —
      // a block-displayed grid still reports its declared track list.
      const clientW = document.documentElement.clientWidth;
      const over = cards
        .flatMap(c => [c, ...c.querySelectorAll('*')])
        .filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > clientW + 0.5 || r.left < -0.5); })
        .length;
      // Distinct top offsets = how many rows the three cards occupy.
      const rows = new Set(cards.map(c => Math.round(c.getBoundingClientRect().top))).size;
      return {
        titles,
        rows,
        over,
        caption: card ? (card.querySelector('h3')?.nextElementSibling?.textContent || '').trim() : null,
        text: card ? card.innerText.replace(/\s+/g, ' ') : null,
        widths: cards.map(c => Math.round(c.getBoundingClientRect().width)),
      };
    });

    ok(m.titles.length === 3, 'three breakdown cards', m.titles.join(' · '));
    ok(m.titles[1] === 'By payment method', 'payment method sits between source and location');
    ok(/paid orders only/i.test(m.caption || ''), 'caption says paid orders only', m.caption);
    // ⚠️ `money()` on this card rounds to whole dollars, like By source and By
    // location — $612.50 renders as $613. That is the existing presentation and
    // is NOT a defect; the CSV export carries the exact cents for reconciling
    // against Square. Asserting $612.50 here fails against correct code.
    ok(/Card\s*\$613/.test(m.text || ''), 'Card row shows $613 (rounded, as the other cards do)');
    // 🔴 EXACT casing. `textTransform: capitalize` rendered this as
    // "E-Transfer" while /admin → Orders renders "e-Transfer" from the very
    // same shared label — caught here, invisible to every static check.
    ok(/e-Transfer\s*\$241/.test(m.text || ''), 'e-Transfer keeps its lowercase e', (m.text || '').match(/[Ee]-Transfer/)?.[0]);
    // 🔴 The legacy method must be its own line, never folded into Card.
    ok(/Stripe/.test(m.text || ''), 'an unrecognised method is printed, not hidden');
    ok(m.over === 0, 'no card paints past the screen edge', `${m.over} overflowing`);
    ok(
      width >= 1025 ? m.rows === 1 : width >= 761 ? m.rows === 2 : m.rows === 3,
      `cards occupy ${m.rows} row(s)`,
      `widths ${m.widths.join('/')}`,
    );

    await page.close();
  }

  console.log(`\n${bad ? `✗ ${bad} FAILED` : '✓ all passed'}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
