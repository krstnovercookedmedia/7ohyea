// Drives /admin → Users with the API stubbed (no Supabase in the sandbox).
// What it proves: the role badge reads off perms, picking a role REPLACES the
// tick list in one PATCH, and ticking a box afterwards flips the label to
// Custom.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;

const USERS = [
  { id: 'u1', email: 'pack@example.com', name: 'Pat', perms: ['overview','orders','products','customers'], active: true, created_at: '2026-09-01T00:00:00Z' },
  { id: 'u2', email: 'odd@example.com',  name: 'Odd', perms: ['orders','blog'], active: true, created_at: '2026-09-02T00:00:00Z' },
];

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const patches = [];
  // ⚠️ Playwright tries the LAST-registered handler first, so the catch-all
  // has to go in FIRST or it swallows /users and the list renders empty —
  // which reads as the section being broken rather than the stub being shadowed.
  await page.route('**/api/admin/**', r => r.fulfill({ json: {} }));
  await page.route('**/api/admin/users*', async r => {
    const m = r.request().method();
    if (m === 'PATCH') { patches.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ json: { ok: true } }); }
    return r.fulfill({ json: { users: USERS } });
  });
  // The panel reads its session from sessionStorage (`adminClient.ts`), not
  // localStorage — seeding the wrong store leaves you on the login screen,
  // which reads exactly like the page having failed to render.
  await page.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '1');
    sessionStorage.setItem('7oh_admin_perms', JSON.stringify([
      'overview', 'orders', 'messages', 'customers', 'products', 'promotions', 'reviews',
      'blog', 'emails', 'campaigns', 'reports', 'subscribers', 'loyalty', 'users',
    ]));
  });
  await page.goto(`http://localhost:${PORT}/admin#users`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Users & access', { timeout: 15000 });

  const badges = await page.locator('.card').evaluateAll(cs =>
    cs.map(c => {
      const n = c.querySelector('div[style*="font-weight: 700"]');
      const s = c.querySelector('select');
      return n && s ? { name: n.textContent, selected: s.value } : null;
    }).filter(Boolean));
  console.log('rows:', JSON.stringify(badges, null, 1));

  // Pick Marketing on the second (Custom) row.
  const sel = page.locator('select[aria-label="Role for odd@example.com"]');
  await sel.selectOption('marketing');
  await page.waitForTimeout(300);
  console.log('PATCHes:', JSON.stringify(patches));
  console.log('after:', await sel.inputValue());

  // Untick one section -> Custom.
  await page.locator('.card', { hasText: 'odd@example.com' }).getByRole('button', { name: /Blog/ }).click();
  await page.waitForTimeout(300);
  console.log('after untick:', await sel.inputValue(), '| badge:',
    await page.locator('.card', { hasText: 'odd@example.com' }).locator('span').first().textContent());

  await b.close();
})();
