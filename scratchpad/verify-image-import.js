// Drives /admin → Blog → Edit with the API stubbed (no Supabase in the sandbox).
//
// What it proves, and none of it can be read off the source:
//   · an article whose `img` is on somebody else's host shows the warning,
//   · one on OUR storage (and one on a local path) shows nothing,
//   · pressing the button posts JSON carrying THAT article's address, and
//   · the answer replaces the field, so the warning clears on its own.
//
// ⚠️ The 56px preview is a plain <img>, so it loads a foreign url perfectly —
// which is exactly why the warning has to exist. Do not read "the thumbnail
// appears" as "the picture works".
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;

const FOREIGN = 'https://cdn.babylovegrowth.ai/covers/what-is-7oh.png';
const OURS = 'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/blog-x-1234567890.webp';
const COPIED = 'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/blog-agency-abcdef0123.webp';

const POSTS = [
  { id: 'agency-post', title: 'An ingested article', excerpt: 'x', body: '<p>x</p>', img: FOREIGN, cat: 'General', date_label: 'Sep 2026', published: true, sort_order: 1 },
  { id: 'ours-post', title: 'Already on our storage', excerpt: 'x', body: '<p>x</p>', img: OURS, cat: 'General', date_label: 'Sep 2026', published: true, sort_order: 2 },
  { id: 'local-post', title: 'A local path', excerpt: 'x', body: '<p>x</p>', img: '/photos/car-red-pouch.webp', cat: 'General', date_label: 'Sep 2026', published: true, sort_order: 3 },
];

const WARN = 'text=This picture is on someone';

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const fails = [];
  const ok = (name, cond, extra = '') => {
    console.log(`${cond ? '  ok  ' : 'FAIL  '}${name}${extra ? '  — ' + extra : ''}`);
    if (!cond) fails.push(name);
  };

  const uploads = [];
  // ⚠️ Catch-all FIRST — Playwright tries the last-registered handler first, so
  // registering it after /blog would swallow the list and the tab would render
  // empty, which reads as the section being broken.
  await page.route('**/api/admin/**', r => r.fulfill({ json: {} }));
  await page.route('**/api/admin/upload', async r => {
    const req = r.request();
    uploads.push({
      contentType: req.headers()['content-type'] || '',
      body: req.postData() || '',
    });
    return r.fulfill({ json: { url: COPIED } });
  });
  // ⚠️ The admin reads `/api/admin/blog`, NOT the public `/api/blog` — stub the
  // wrong one and the catch-all above answers `{}`, the list renders empty, and
  // it reads exactly like the Blog tab being broken.
  await page.route('**/api/admin/blog*', r => r.fulfill({ json: { posts: POSTS } }));

  await page.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '1');
    sessionStorage.setItem('7oh_admin_perms', JSON.stringify([
      'overview', 'orders', 'messages', 'customers', 'products', 'promotions',
      'reviews', 'blog', 'emails', 'campaigns', 'reports', 'subscribers', 'loyalty', 'users',
    ]));
  });
  await page.goto(`http://localhost:${PORT}/admin#blog`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=An ingested article', { timeout: 20000 });

  const openPost = async (title) => {
    // Back out of any open editor first.
    const back = page.locator('button:has-text("← Back")');
    if (await back.count()) await back.first().click();
    await page.waitForSelector(`text=${title}`, { timeout: 10000 });
    // Rows are direct children of the list card. A bare `div` filter matches
    // every ancestor as well and picks whichever one Playwright resolves last.
    await page.locator('.card > div', { hasText: title }).getByRole('button', { name: 'Edit' }).click();
    await page.waitForSelector('text=Edit article', { timeout: 10000 });
  };

  // ── 1. the foreign cover warns ────────────────────────────────────────────
  await openPost('An ingested article');
  ok('foreign url warns', await page.locator(WARN).count() > 0);
  ok('the button is offered with it', await page.locator('button:has-text("Copy it onto our storage")').count() > 0);
  const field = page.locator('input[value*="babylovegrowth"]');
  ok('the field still holds the original address', await field.count() > 0,
    'this is what makes the copy possible at all');

  // ── 2. pressing it posts JSON carrying that address ───────────────────────
  await page.locator('button:has-text("Copy it onto our storage")').click();
  await page.waitForTimeout(600);
  ok('one request went out', uploads.length === 1, `saw ${uploads.length}`);
  const sent = uploads[0] || {};
  ok('it is JSON, not multipart', (sent.contentType || '').includes('application/json'), sent.contentType);
  let parsed = {};
  try { parsed = JSON.parse(sent.body || '{}'); } catch {}
  ok('it carries the field’s own url', parsed.url === FOREIGN, String(parsed.url));
  ok('and the blog scope', parsed.scope === 'blog', String(parsed.scope));
  ok('and the article’s slug as the key hint', parsed.productId === 'agency-post', String(parsed.productId));

  // ── 3. the answer replaces the field and the warning clears ───────────────
  ok('the field is now OUR url', await page.locator(`input[value="${COPIED}"]`).count() > 0);
  ok('the warning is gone, with nothing to dismiss', await page.locator(WARN).count() === 0);

  // ── 4. the two healthy shapes say nothing ─────────────────────────────────
  await openPost('Already on our storage');
  ok('a supabase url does not warn', await page.locator(WARN).count() === 0);
  await openPost('A local path');
  ok('a local path does not warn', await page.locator(WARN).count() === 0);

  await page.screenshot({ path: 'scratchpad/image-import.png', fullPage: false });
  await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nall good');
  process.exit(fails.length ? 1 : 0);
})();
