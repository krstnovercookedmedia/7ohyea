const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  let calls = 0;
  // Always answer "no rates" so the notice is on screen.
  await p.route('**/api/shipping-rates', r => { calls++; r.fulfill({ status: 200, contentType: 'application/json', body: '{"rates":[]}' }); });
  await p.goto('http://localhost:3300/product/berry-cherry-15', { waitUntil: 'domcontentloaded' });
  await p.evaluate(() => { document.documentElement.setAttribute('data-age-ok','1'); localStorage.setItem('7oh_age','1'); });
  for (let i = 0; i < 20; i++) {
    try { await p.locator('.buy-row button.btn-primary').first().click({ timeout: 2000 }); break; }
    catch { await p.waitForTimeout(800); }
  }
  await p.goto('http://localhost:3300/cart', { waitUntil: 'domcontentloaded' });
  await p.locator('button:visible', { hasText: /Continue to checkout/i }).first().click();
  const fill = async (ph, v) => { const l = p.locator(`input[placeholder*="${ph}" i]:visible`).first(); if (await l.count()) await l.fill(v); };
  for (const [k,v] of [['name','Test Person'],['email','t@example.com'],['phone','2505550134'],['street','3206 Arrowsmith Rd'],['city','Nanaimo']]) await fill(k,v);
  await p.locator('input[autocomplete="postal-code"]').first().fill('V9T 5V3');
  await p.locator('input[autocomplete="address-line1"], input[placeholder*="Street" i]').first().fill('3206 Arrowsmith Rd').catch(()=>{});
  await p.locator('input[autocomplete="address-level2"], input[placeholder*="City" i]').first().fill('Nanaimo').catch(()=>{});
  await p.waitForTimeout(3000);
  const before = calls;
  const btn = p.locator('button', { hasText: /^Try again$/ });
  const visible = await btn.count() && await btn.first().isVisible();
  const streetSel = 'input[autocomplete="postal-code"]';
  const formBefore = await p.locator(streetSel).first().inputValue().catch(()=>'');
  if (visible) { await btn.first().click(); await p.waitForTimeout(2500); }
  const formAfter = await p.locator(streetSel).first().inputValue().catch(()=>'');
  console.log(JSON.stringify({ noticeVisible: !!visible, callsBefore: before, callsAfter: calls, refired: calls > before, postalBefore: formBefore, postalAfter: formAfter, formKept: formBefore === formAfter && !!formBefore }, null, 1));
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
