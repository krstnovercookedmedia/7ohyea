/**
 * /admin → Products → Edit → "Sold by". Can a powder actually be added?
 *
 *   PORT=3210 node scratchpad/verify-product-unit.js
 *
 * 🔑 **The property no static test can reach: the owner types GRAMS and the
 * database gets TENTHS.** `productUnit.test.ts` proves the arithmetic and that
 * the panel passes the unit down; only a browser proves that typing `0.5` into
 * the size box leaves `pack_prices: { "5": … }` in the request body. So this
 * reads the body that actually leaves the browser, the way
 * `verify-optin.js` and `verify-ship-address.js` do.
 *
 * ⚠️ Traps, each of which reads as the Products tab being broken:
 *  - the admin session lives in **sessionStorage** under `7oh_admin_key`, not
 *    localStorage. Seed the wrong store and you sit on the login screen.
 *  - Playwright tries the **last-registered** route first, so an
 *    `** /api/admin/**` catch-all must go in BEFORE the specific stubs or it
 *    swallows them and the product list renders empty.
 *  - the list fetches **`/api/admin/products`**; `/api/products` is the public
 *    one and stubbing it does nothing here.
 */
const { chromium } = require('@playwright/test');

const PORT = process.env.PORT || 3210;
const BASE = `http://localhost:${PORT}`;
const EXE = process.env.PW_CHROMIUM_PATH || undefined;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

const TABLET = {
  id: 'demo-15', name: '15 mg Demo Tablet', sub: 'Mid', cat: 'tab7oh', strength: 's15',
  tone: 't1', price: 3, pack_prices: { '1': 3, '10': 28 }, pack_compare_at: null,
  sold_out_packs: [], unit: null, sale_percent: 0, active: true, sort_order: 0,
  img: '', blurb: '', badge: null, stock: null, cost: 0, gallery: null,
};
const POWDER = {
  ...TABLET, id: 'demo-powder', name: 'Demo MGM Powder', cat: 'mgm', strength: 'powder',
  price: 9, pack_prices: { '5': 45, '10': 80 }, unit: { label: 'g', per: 10 },
};

async function openProducts(page, products) {
  // Catch-all FIRST — Playwright tries the most recently registered route.
  await page.route('**/api/admin/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/api/admin/products**', r => {
    if (r.request().method() !== 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ product: products[0] }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products }) });
  });
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('7oh_admin_key', 'test-key');
      sessionStorage.setItem('7oh_admin_owner', '1');
      sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['products']));
      sessionStorage.setItem('7oh_admin_name', 'Tester');
    } catch {}
  });
  await page.goto(`${BASE}/admin#products`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Add product', { timeout: 15000 });
}

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });

  // 1 — the control exists at all, which is the whole report.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    await openProducts(page, [TABLET]);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    console.log('\n1 · a tablet opens on "Each", and the grid says tablets');
    ok(await page.getByRole('radio', { name: /Each/ }).isChecked(), 'Each (tablets) is selected');
    const txt = await page.innerText('body');
    ok(/Tablets/.test(txt) && /Per tablet/.test(txt), 'the pack grid is headed Tablets / Per tablet');
    ok(!/Size \(g\)/.test(txt), 'no gram heading on a tablet');
    await page.close();
  }

  // 2 — 🔴 a powder shows GRAMS, and the per-unit column is the price per GRAM.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    await openProducts(page, [POWDER]);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    console.log('\n2 · a powder reads in grams, not in tenths');
    ok(await page.getByRole('radio', { name: /By weight/ }).isChecked(), 'By weight (grams) is selected');
    const sizes = await page.locator('input[aria-label^="Pack size"]').evaluateAll(els => els.map(e => e.value));
    ok(JSON.stringify(sizes) === JSON.stringify(['0.5', '1']), `sizes read ${JSON.stringify(sizes)} — grams, not 5 and 10`);
    const txt = await page.innerText('body');
    ok(/Size \(g\)/.test(txt) && /Per g/.test(txt), 'the grid is headed Size (g) / Per g');
    // $45 for 0.5 g is $90/g. Divided by the stored 5 it would read $9.00.
    ok(/\$90\.00/.test(txt), 'the per-gram column reads $90.00, not $9.00 per tenth');
    await page.close();
  }

  // 3 — 🔴 THE ONE THAT MATTERS: grams typed in, tenths sent out.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    let body = null;
    await openProducts(page, [POWDER]);
    page.on('request', r => {
      if (r.url().includes('/api/admin/products') && r.method() === 'PATCH') {
        try { body = JSON.parse(r.postData() || '{}'); } catch {}
      }
    });
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    const size = page.locator('input[aria-label^="Pack size"]').first();
    await size.fill('2.5');
    await size.blur();
    await page.getByRole('button', { name: /^Save/ }).first().click();
    await page.waitForTimeout(1200);
    console.log('\n3 · typing 2.5 g stores 25 tenths');
    ok(!!body, 'the save request was captured');
    ok(body && body.pack_prices && '25' in body.pack_prices, `pack_prices keys: ${body ? Object.keys(body.pack_prices || {}) : 'none'}`);
    ok(body && !('5' in (body.pack_prices || {})), 'the old 0.5 g key is gone, not duplicated');
    ok(body && body.unit && body.unit.per === 10, 'unit travels with it');
    await page.close();
  }

  // 4 — a weight between steps is REFUSED and says why, rather than silently
  // not saving. On a powder 0.55 g is an entirely plausible thing to type.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    await openProducts(page, [POWDER]);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    const size = page.locator('input[aria-label^="Pack size"]').first();
    await size.fill('0.55');
    await size.blur();
    await page.waitForTimeout(300);
    console.log('\n4 · a between-steps weight is refused out loud');
    const alert = await page.locator('[role="alert"]').allInnerTexts();
    ok(alert.some(t => /0\.1 g/.test(t)), `the message names the step: ${JSON.stringify(alert)}`);
    ok(!alert.some(t => /whole number/i.test(t)), 'it does NOT tell a powder to use a whole number');
    await page.close();
  }

  // 5 — switching a tablet to weight relabels the ladder immediately, so the
  // reinterpretation is visible at the moment it is made.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    await openProducts(page, [TABLET]);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    await page.getByRole('radio', { name: /By weight/ }).check();
    await page.waitForTimeout(250);
    console.log('\n5 · switching to weight re-reads the sizes, visibly');
    const sizes = await page.locator('input[aria-label^="Pack size"]').evaluateAll(els => els.map(e => e.value));
    ok(JSON.stringify(sizes) === JSON.stringify(['0.1', '1']), `1 and 10 now read ${JSON.stringify(sizes)}`);
    const txt = await page.innerText('body');
    ok(/re-reads the sizes below/i.test(txt), 'and the panel warns that it did');
    await page.close();
  }

  // 6 — the two dropdowns offer every category and strength a product can hold.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    await openProducts(page, [TABLET]);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    console.log('\n6 · MGM and SR17018 can be chosen at all');
    const cats = await page.locator('select').nth(0).evaluateAll(els => []);
    const all = await page.evaluate(() => [...document.querySelectorAll('select')]
      .map(s => [...s.options].map(o => o.value)));
    const catSel = all.find(o => o.includes('tab7oh'));
    const strSel = all.find(o => o.includes('s15'));
    ok(catSel && catSel.includes('mgm'), 'MGM-15 is in the category menu');
    ok(catSel && catSel.includes('sr17018'), 'SR17018 is in the category menu');
    ok(catSel && !catSel.includes('all'), '"all" is NOT offered as a category');
    ok(strSel && strSel.includes('powder'), 'the Powder strength is in the menu');
    ok(strSel && strSel.includes('s80'), '80 mg is in the menu');
    void cats;
    await page.close();
  }

  // 7 — 🔴 the four fields say which scale they are in, and the MONEY three no
  // longer say the same thing as STOCK.
  //
  // ⚠️ Rewritten 2026-11-09 in the change that made the old form false — it
  // asserted `per 0.1 g` on all four. Owner: *"its still 0.1, it should be
  // 0.5"*. Price, cost and compare-at are filled in per the smallest size SOLD
  // (measured: every live powder's `price` equals its own 0.5 g rung), so they
  // name that. `stock` KEEPS the base unit: it is the one really counted in
  // tenths, because `unitsFor()` reserves `qty x pack` against it, so moving it
  // would be wrong by five in the direction that oversells.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    await openProducts(page, [POWDER]);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    console.log('\n7 · the money fields name the size sold; stock names the base unit');
    const txt = await page.innerText('body');
    // POWDER's ladder is { 5, 10 } — 0.5 g and 1 g.
    for (const label of ['Price (CAD) — per 0.5 g', 'Cost — your cost (for profit) — per 0.5 g',
      'Compare-at price (blank = hide) — per 0.5 g']) {
      ok(txt.includes(label), `"${label}"`);
    }
    ok(txt.includes('Stock qty (blank = unlimited) — in 0.1 g units'),
      '🔴 stock still reads 0.1 g units — relabelling it would oversell by five');
    ok(!/Price \(CAD\) — per 0\.1 g/.test(txt), 'the money labels no longer say 0.1 g');
    // 🔴 The gloss is on the SAME basis as the label: 9 per 0.5 g is $18/g.
    // Left on the base unit it would read $90.00 per g under "per 0.5 g" —
    // arithmetic the reader can see is wrong.
    ok(/= \$18\.00 per g/.test(txt), 'the price is restated on the basis the label names');
    ok(!/= \$90\.00 per g/.test(txt), 'and NOT on the old base-unit basis');
    await page.close();
  }

  // 7b — a powder whose ladder really does start at a tenth still reads 0.1 g.
  // The label follows the product, it is not a blanket rename to 0.5.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    await openProducts(page, [{ ...POWDER, pack_prices: { '1': 9, '5': 45 } }]);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    console.log('\n7b · a ladder starting at a tenth still says 0.1 g');
    const txt = await page.innerText('body');
    ok(txt.includes('Price (CAD) — per 0.1 g'), 'the label follows the ladder, not a fixed 0.5');
    ok(/= \$90\.00 per g/.test(txt), 'and the gloss follows it too');
    await page.close();
  }

  // 8 — a tablet is byte-identical: no gloss, no unit in any label.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    await openProducts(page, [TABLET]);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    console.log('\n8 · a tablet carries no gloss at all');
    const txt = await page.innerText('body');
    ok(txt.includes('Price (CAD)') && !/Price \(CAD\) —/.test(txt), 'the price label is unchanged');
    ok(!/per 0\.1/.test(txt), 'no base-unit gloss anywhere');
    ok(!/ per g\b/.test(txt), 'no per-gram restatement');
    await page.close();
  }

  // 9 — an EMPTY stock box means unlimited, and must not read as "0 g".
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    await openProducts(page, [{ ...POWDER, stock: null }]);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    console.log('\n9 · an unlimited powder does not read as sold out');
    const txt = await page.innerText('body');
    ok(!/0 g in stock/.test(txt), 'no "0 g in stock" on an untracked product');
    await page.close();
  }

  // 10 — 🔴 THE BOX MUST NEVER READ "NaN". Reported 2026-10-29 from a
  // photograph of the Stock field on a phone. `Number(v)` on a free-text input
  // yields NaN for one stray character, and `JSON.stringify` turns NaN into
  // null — so the box showed NaN and Save stored "unlimited stock" silently.
  // Only a browser can see the rendered value, which is why this case exists.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    let body = null;
    await openProducts(page, [POWDER]);
    page.on('request', r => {
      if (r.url().includes('/api/admin/products') && r.method() === 'PATCH') {
        try { body = JSON.parse(r.postData() || '{}'); } catch {}
      }
    });
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.waitForSelector('text=Sold by', { timeout: 8000 });
    // ⚠️ Scoped by LABEL, never by index — the panel has other number boxes,
    // and `Field` renders <label><span>…</span><input/></label>.
    const stock = page.locator('label').filter({ hasText: 'Stock qty' }).locator('input');
    await stock.fill('1000');
    await stock.fill('1000 g');          // the shape a person actually types
    await page.waitForTimeout(150);
    console.log('\n10 · a stray character never renders as NaN');
    const shown = await stock.inputValue();
    ok(shown !== 'NaN', `stock box reads ${JSON.stringify(shown)}, not "NaN"`);
    ok(shown === '1000', 'it keeps the last good figure rather than clearing');
    await page.getByRole('button', { name: /^Save/ }).first().click();
    await page.waitForTimeout(1200);
    ok(!!body, 'the save request was captured');
    ok(body && body.stock === 1000, `stock saved as ${body && JSON.stringify(body.stock)} — never a silent null`);
    await page.close();
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
