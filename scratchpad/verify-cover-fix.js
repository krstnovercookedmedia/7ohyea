// Drives /admin → Blog → "Copy cover photos onto our storage".
//
// What it proves, none of which can be read off the source: the button really
// calls the route MORE THAN ONCE when the route reports work remaining, it
// stops when told `done`, it reloads the list afterwards, it names each
// failure, and a 500 is reported rather than being read as "every cover is
// already fine".
//
// ⚠️ The route itself is stubbed. There is no Supabase here and no egress to
// the agency CDN, so a real run could only ever report a failed read — which
// is correct behaviour and proves nothing about the panel.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;

const OURS = 'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/blog-a-1234567890.webp';
const FOREIGN = 'https://cdn.babylovegrowth.ai/covers/what-is-7oh.png';

const POSTS = [
  { id: 'agency-a', title: 'First ingested article', excerpt: 'x', body: '<p>x</p>', img: FOREIGN, cat: 'General', date_label: 'Sep 2026', published: true, sort_order: 1 },
  { id: 'agency-b', title: 'Second ingested article', excerpt: 'x', body: '<p>x</p>', img: FOREIGN, cat: 'General', date_label: 'Sep 2026', published: true, sort_order: 2 },
  { id: 'fine', title: 'Already fine', excerpt: 'x', body: '<p>x</p>', img: OURS, cat: 'General', date_label: 'Sep 2026', published: true, sort_order: 3 },
];

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const fails = [];
  const ok = (name, cond, extra = '') => {
    console.log(`${cond ? '  ok  ' : 'FAIL  '}${name}${extra ? '  — ' + extra : ''}`);
    if (!cond) fails.push(name);
  };

  const open = async (coversHandler) => {
    const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
    const calls = [];
    let blogReads = 0;
    // Catch-all FIRST — Playwright tries the last-registered handler first.
    await page.route('**/api/admin/**', r => r.fulfill({ json: {} }));
    await page.route('**/api/admin/blog*', r => { blogReads++; return r.fulfill({ json: { posts: POSTS } }); });
    await page.route('**/api/admin/blog/covers', async r => {
      calls.push(1);
      return coversHandler(r, calls.length);
    });
    await page.addInitScript(() => {
      sessionStorage.setItem('7oh_admin_key', 'x');
      sessionStorage.setItem('7oh_admin_owner', '1');
      sessionStorage.setItem('7oh_admin_perms', JSON.stringify([
        'overview', 'orders', 'messages', 'customers', 'products', 'promotions',
        'reviews', 'blog', 'emails', 'campaigns', 'reports', 'subscribers', 'loyalty', 'users',
      ]));
    });
    await page.goto(`http://localhost:${PORT}/admin#blog`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=First ingested article', { timeout: 20000 });
    return { page, calls, reads: () => blogReads };
  };

  const BTN = 'button:has-text("Copy cover photos onto our storage")';

  // ── 1. it keeps calling while the route reports work remaining ────────────
  {
    const { page, calls, reads } = await open((r, n) => {
      if (n === 1) return r.fulfill({ json: { checked: 3, needed: 2, remaining: 1, done: false, results: [{ id: 'agency-a', title: 'First ingested article', ok: true, url: OURS }] } });
      return r.fulfill({ json: { checked: 3, needed: 2, remaining: 0, done: true, results: [{ id: 'agency-b', title: 'Second ingested article', ok: true, url: OURS }] } });
    });
    const before = reads();
    ok('the button is on the Blog tab', await page.locator(BTN).count() > 0);
    await page.locator(BTN).click();
    await page.waitForSelector('text=Copied 2 covers', { timeout: 15000 });
    ok('it called the route twice, not once', calls.length === 2, `${calls.length} call(s)`);
    ok('and stopped once told done', calls.length === 2);
    ok('it reports BOTH passes as one total', await page.locator('text=Copied 2 covers onto our storage').count() > 0);
    ok('it states what was checked', await page.locator('text=Checked 3').count() > 0);
    ok('it reloaded the article list', reads() > before, `${before} → ${reads()}`);
    await page.close();
  }

  // ── 2. failures are named, not just counted ───────────────────────────────
  {
    const { page } = await open(r => r.fulfill({ json: {
      checked: 3, needed: 2, remaining: 0, done: true,
      results: [
        { id: 'agency-a', title: 'First ingested article', ok: true, url: OURS },
        { id: 'agency-b', title: 'Second ingested article', ok: false, reason: 'The image could not be fetched, or is not an image any more.' },
      ],
    } }));
    await page.locator(BTN).click();
    await page.waitForSelector('text=1 could not be copied', { timeout: 15000 });
    const panel = await page.locator('[role="status"]').first().innerText();
    ok('the failing article is named', panel.includes('Second ingested article'), panel.split('\n').pop());
    ok('with its reason beside it', /could not be fetched/.test(panel));
    ok('the one that worked is not listed as a failure', !panel.includes('First ingested article'));
    await page.close();
  }

  // ── 3. a 500 is reported, never read as "all fine" ────────────────────────
  {
    const { page, reads } = await open(r => r.fulfill({ status: 500, json: { error: 'Could not read the articles.' } }));
    const before = reads();
    await page.locator(BTN).click();
    await page.waitForSelector('[role="status"]', { timeout: 15000 });
    const panel = await page.locator('[role="status"]').first().innerText();
    ok('a failed read says so', panel.includes('Could not read the articles.'), panel);
    // 🔴 The assertion this case exists for.
    ok('and NEVER claims the covers are fine', !/already on our storage/.test(panel));
    ok('nothing was reloaded on a failure', reads() === before);
    await page.close();
  }

  // ── 4. nothing to do reads as nothing to do ───────────────────────────────
  {
    const { page } = await open(r => r.fulfill({ json: { checked: 39, needed: 0, remaining: 0, done: true, results: [] } }));
    await page.locator(BTN).click();
    await page.waitForSelector('[role="status"]', { timeout: 15000 });
    const panel = await page.locator('[role="status"]').first().innerText();
    ok('it says every cover is already ours', /already on our storage/.test(panel), panel);
    ok('and still states the count it checked', panel.includes('39'));
    await page.close();
  }

  await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nall good');
  process.exit(fails.length ? 1 : 0);
})();
