// Look at /admin on a phone the way the owner does, instead of measuring it.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3199;
const OUT = process.env.OUT || '/tmp/claude-0/-home-user-7ohyea/ad92275f-665d-51ce-a609-29c96390221a/scratchpad';

const ORDER = { id: 1, order_number: 'ORD-TEST0001', created_at: '2026-09-22T23:10:00Z',
  name: 'Alexandra Featherstonehaugh', email: 'alexandra.featherstonehaugh@example.com',
  subtotal: 200, shipping: 25, tax: 13.13, total: 238.13, payment_status: 'pending',
  fulfillment_status: 'unfulfilled', payment_method: 'card', source: 'google', medium: 'cpc',
  items: [{ id: 'berry-cherry-15', qty: 1, pack: 100 }],
  address: { street: '123 Main St', city: 'Nanaimo', province: 'BC', postal: 'V9T 5V3', phone: '2505550134' } };

const ROUTES = {
  '/api/orders': { orders: [ORDER] },
  '/api/admin/overview': { revenueToday: 191.4, paidToday: 1, ordersToday: 2, pending: 1, pendingValue: 238.13, activeChats: 0, recentOrders: [ORDER], recentChats: [] },
  '/api/admin/discount-codes': { codes: [{ id: 'd1', code: 'WELCOME10', type: 'percent', value: 10, uses_count: 3, max_uses: 100, active: true, created_at: '2026-09-01T00:00:00Z', starts_at: null, expires_at: null }] },
  '/api/admin/subscribers': { subscribers: [{ email: 'someone@example.com', subscribed_at: '2026-09-01T00:00:00Z' }], total: 1, week: 0, month: 0 },
  '/api/admin/reports': { period: 'day', series: [], bySource: [], byPlace: [], today: { revenue: 191, profit: 91, orders: 2 }, week: { revenue: 800, profit: 300, orders: 9 }, month: { revenue: 3200, profit: 1100, orders: 38 }, costsSet: false },
  '/api/admin/customers': { customers: [{ email: 'jordan@example.com', name: 'Jordan Marchetti', joinedAt: '2026-08-01T00:00:00Z', lastSignIn: null, orderCount: 4, totalSpent: 512.4, loyaltyPoints: 12, hasAccount: true }] },
};

const TABS = (process.env.TABS || 'overview,orders,products,customers,promotions,users').split(',');

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const W = Number(process.env.W || 390);
  const page = await b.newPage({ viewport: { width: W, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '1');
    sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['overview','orders','messages','customers','products','promotions','reviews','blog','emails','campaigns','reports','subscribers','loyalty','users']));
  });
  await page.route('**/api/**', r => {
    const u = r.request().url();
    const hit = Object.keys(ROUTES).find(k => u.includes(k));
    return r.fulfill({ json: hit ? ROUTES[hit] : {} });
  });
  for (const t of TABS) {
    await page.goto(`http://localhost:${PORT}/admin#${t}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    const f = `${OUT}/mob-${W}-${t}.png`;
    await page.screenshot({ path: f, fullPage: true });
    const info = await page.evaluate(vw => ({
      docScroll: document.documentElement.scrollWidth,
      bodyScroll: document.body.scrollWidth,
      vw,
      worst: [...document.querySelectorAll('body *')]
        .map(el => ({ el, r: el.getBoundingClientRect() }))
        .filter(x => x.r.width > 0 && x.r.right > vw + 1)
        .sort((a, b2) => b2.r.right - a.r.right)
        .slice(0, 4)
        .map(x => `${(x.el.className || x.el.tagName).toString().slice(0, 34)} → ${Math.round(x.r.right)}px`),
    }), W);
    console.log(`${t.padEnd(12)} doc ${info.docScroll} body ${info.bodyScroll} vw ${info.vw}`);
    for (const w of info.worst) console.log(`             over: ${w}`);
  }
  await b.close();
})();
