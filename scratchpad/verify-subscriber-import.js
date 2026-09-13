// The bulk-add panel in /admin → Subscribers, driven in a real browser.
//
// What a unit test cannot see here: whether the preview actually updates as you
// type, whether a 1,193-address paste renders without hanging the tab, and
// whether the button is disabled when there is nothing to add.
//
// ⚠️ THE SANDBOX HAS NO SUPABASE, so every write fails at the database. That is
// expected and is not what this checks — the route is exercised by
// subscriberImport.test.ts and by a replay against a scratch Postgres. What
// this proves is the half that only exists in a browser: the panel, the live
// preview, and that the request goes out with the right body.
//
//   ADMIN_PASSWORD=… npx next start -p 3133
//   PORT=3133 PW_CHROMIUM_PATH=… node scratchpad/verify-subscriber-import.js
const { chromium } = require('playwright');

const PORT = process.env.PORT || 3133;
const PW = process.env.ADMIN_PW || 'testpw123';
const EXEC = process.env.PW_CHROMIUM_PATH || undefined;

(async () => {
  const browser = await chromium.launch({ executablePath: EXEC });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();

  // Watch what actually leaves the browser. The body is the thing the route
  // acts on, so asserting on the on-screen preview alone would pass against a
  // panel that previews one list and posts another.
  const sent = [];
  page.on('request', r => {
    if (r.url().includes('/api/admin/subscribers') && r.method() === 'PUT') {
      try { sent.push(JSON.parse(r.postData() || '{}').emails || []); } catch { sent.push(null); }
    }
  });

  // 🔴 The write is STUBBED, and it has to be. There is no Supabase here, so
  // the first chunk genuinely fails — which is the route behaving correctly and
  // the panel behaving correctly (it stops and reports how far it got), and it
  // means the chunk loop never runs past request one. Stubbing success is the
  // only way to exercise the thing this script exists for: that a 1,193-address
  // paste leaves the browser as three complete, correctly-sized requests.
  await page.route('**/api/admin/subscribers', async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    const emails = JSON.parse(route.request().postData() || '{}').emails || [];
    await route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, added: emails.length, existing: 0, rejected: 0, needsMigration: false }),
    });
  });

  await page.goto(`http://localhost:${PORT}/admin`, { waitUntil: 'domcontentloaded' });
  await page.fill('input[type="password"]', PW);
  await page.click('button[type="submit"], button:has-text("Sign in")');
  await page.waitForTimeout(2500);

  // Subscribers lives under Marketing in the grouped sidebar.
  await page.click('text=Subscribers').catch(() => {});
  await page.waitForTimeout(1500);

  const openBtn = page.locator('button', { hasText: '+ Add subscribers' });
  console.log('panel button present:', (await openBtn.count()) > 0 ? '✓' : '✗ MISSING');
  await openBtn.first().click();
  await page.waitForTimeout(400);

  const ta = page.locator('.card textarea').first();
  console.log('textarea present:', (await ta.count()) > 0 ? '✓' : '✗ MISSING');

  // Nothing typed → nothing to add, and the button must say so rather than
  // sending an empty request the route answers 400 to.
  const addBtn = page.locator('button', { hasText: /Add .*to the list/ }).first();
  console.log('button disabled when empty:', await addBtn.isDisabled() ? '✓' : '✗ ENABLED');

  // A realistic messy paste: names, angle brackets, mixed separators, a repeat,
  // a case variant of that repeat, and two lines that are not addresses.
  const messy = [
    'Jane Doe <jane@example.com>',
    'bob@example.com, CAROL@example.com; dave@example.com',
    'BOB@example.com',
    'Not An Address',
    'broken@',
    'mailto:erin@example.com',
  ].join('\n');
  await ta.fill(messy);
  await page.waitForTimeout(300);
  const panel = page.locator('.card', { hasText: 'Add subscribers' }).first();
  const preview = (await panel.innerText()).replace(/\s+/g, ' ');
  const m = /(\d+ addresses? found[^]*?)(Add \d|Clear|$)/.exec(preview);
  console.log('messy paste →', (m ? m[1] : '??').trim());

  // Then the size this was actually built for.
  const many = Array.from({ length: 1193 }, (_, i) => `person${i}@example.com`).join('\n');
  const t0 = Date.now();
  await ta.fill(many);
  await page.waitForTimeout(600);
  const bigPreview = await panel.innerText();
  console.log(`1193-address paste: previewed in ${Date.now() - t0}ms →`,
    bigPreview.replace(/\s+/g, ' ').match(/(\d+) addresses found/)?.[0] || '??');

  // Accept the confirm and let the whole chunk loop run against the stub. What
  // is being checked is the chunking of the request BODIES — three requests,
  // 500/500/193, every address present exactly once and already lowercase.
  page.on('dialog', d => d.accept());
  await page.locator('button', { hasText: /Add 1193 to the list/ }).first().click();
  await page.waitForTimeout(6000);
  console.log('result line:', (await panel.innerText()).replace(/\s+/g, ' ').match(/Added \d+[^]{0,60}/)?.[0] || '(none)');

  console.log('PUT requests:', sent.length, '· chunk sizes:', sent.map(a => (a ? a.length : 'unparsed')).join(', '));
  const all = sent.flat();
  console.log('total addresses sent:', all.length,
    all.length === 1193 ? '✓' : '✗ LOST SOME');
  console.log('every address lowercase and unique:',
    new Set(all).size === all.length && all.every(e => e === e.toLowerCase()) ? '✓' : '✗');

  await browser.close();
})();
