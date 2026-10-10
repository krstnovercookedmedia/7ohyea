/**
 * Does the "NEW" chip actually PAINT, on both e-Transfer surfaces?
 *
 * The static guard reads source. This reads the rendered pixels — the chip was
 * asked for by eye ("light yellow", "in bold"), so the only honest check is
 * what a customer sees.
 *
 *   PORT=3210 node scratchpad/verify-etransfer-badge.js
 *
 * ⚠️ Traps, each of which reads as the feature being broken:
 *  - the age gate key is `7oh_age`, NOT `7oh_age_ok`; seed the wrong one and the
 *    overlay swallows every click.
 *  - the cart's zustand key is `7oh-cart`, with a HYPHEN.
 *  - there are TWO "Continue to checkout" buttons and one is display:none at
 *    each width — use `button:visible`.
 *  - Place order is refused until `quotePending` clears: the quoting effect
 *    debounces 900ms BEFORE it asks, so the click must wait it out.
 */
const { chromium } = require('@playwright/test');

const PORT = process.env.PORT || 3210;
const BASE = `http://localhost:${PORT}`;
const EXE = process.env.PW_CHROMIUM_PATH || undefined;

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { c ? pass++ : fail++; console.log(`${c ? '  ok  ' : 'FAIL  '}${m}${extra ? ` — ${extra}` : ''}`); };

const lum = (r, g, b) => {
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const rgb = s => (s.match(/\d+/g) || []).slice(0, 3).map(Number);
const contrast = (a, b) => {
  const [hi, lo] = [lum(...a), lum(...b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });

  for (const width of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();

    // Serve the catalogue instantly — /api/products waits out its timeout here
    // (~7s), which is longer than the page's own fetchWithTimeout, so an
    // unstubbed run keeps the SEEDED catalogue and the cart prices differently.
    const products = await (await ctx.request.get(`${BASE}/api/products`).catch(() => null))?.json?.().catch(() => null) || null;
    if (products) await page.route('**/api/products', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(products) }));
    await page.route('**/api/shipping-rates', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rates: [] }) }));

    await page.addInitScript(() => {
      localStorage.setItem('7oh_age', '1');
      localStorage.setItem('7oh-cart', JSON.stringify({
        state: { items: [{ id: 'berry-cherry-15', qty: 1, pack: 1 }], buyNow: null }, version: 0,
      }));
    });

    console.log(`\n── ${width}px ──`);
    await page.goto(`${BASE}/cart`, { waitUntil: 'networkidle' });
    await page.locator('button:visible', { hasText: /Continue to checkout/i }).first().click();
    await page.waitForTimeout(600);

    // 1 — the payment picker
    const etransfer = page.locator('label', { hasText: 'Interac e-Transfer' }).first();
    await etransfer.waitFor({ timeout: 5000 });

    const strong = etransfer.locator('strong').first();
    const bolded = await strong.innerText().catch(() => '');
    ok(/@/.test(bolded), 'picker: the address is in its own <strong>', bolded);
    const weight = await strong.evaluate(el => getComputedStyle(el).fontWeight).catch(() => '');
    ok(Number(weight) >= 600, 'picker: it computes as bold', `fontWeight ${weight}`);

    const chips = etransfer.locator('span').filter({ hasText: /^NEW$/ });
    ok(await chips.count() > 0, 'picker: a NEW chip is rendered');
    if (await chips.count()) {
      const chip = chips.first();
      const box = await chip.boundingBox();
      ok(box && box.width > 0 && box.height > 0, 'picker: the chip has a real box',
        box ? `${Math.round(box.width)}×${Math.round(box.height)}` : 'none');
      const st = await chip.evaluate(el => {
        const c = getComputedStyle(el);
        return { bg: c.backgroundColor, fg: c.color };
      });
      const ratio = contrast(rgb(st.bg), rgb(st.fg));
      ok(ratio >= 4.5, 'picker: chip text clears AA on its own ground', `${ratio.toFixed(2)}:1`);
      const [r, g, b] = rgb(st.bg);
      ok(r > 200 && g > 200 && b < r - 40, 'picker: the chip really is yellow', st.bg);
    }

    // 2 — the pay panel. `?preview=pay` renders it with sample data, which is
    //     what it exists for; driving a real checkout here reached the order
    //     route and was refused, leaving these assertions SKIPPED — a check
    //     that silently inspects nothing is the one thing this repo cannot
    //     afford, so the panel is opened directly instead.
    await page.goto(`${BASE}/cart?preview=pay`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    // ⚠️ The label is uppercased by CSS, so the DOM text is "Send to" — and the
    //    chip now lives in that same div, making its text "Send toNEW". An
    //    exact-text locator therefore finds nothing and reads as the panel
    //    being missing. Locate the CHIP and check what it sits beside.
    await page.locator('span').filter({ hasText: /^NEW$/ }).first().waitFor({ timeout: 5000 });
    const panelChip = page.locator('span').filter({ hasText: /^NEW$/ }).first();
    const beside = await panelChip.evaluate(el => (el.parentElement?.textContent || '').trim());
    ok(/^Send to/i.test(beside), 'pay panel: the chip sits on the SEND TO label row', beside);
    if (await panelChip.count()) {
      const st = await panelChip.evaluate(el => {
        const c = getComputedStyle(el);
        const panel = el.closest('.card');
        return { bg: c.backgroundColor, fg: c.color, op: c.opacity, panelBg: panel ? getComputedStyle(panel).backgroundColor : '' };
      });
      const ratio = contrast(rgb(st.bg), rgb(st.fg));
      ok(ratio >= 4.5, 'pay panel: chip clears AA on its own ground', `${ratio.toFixed(2)}:1`);
      ok(Number(st.op) === 1, 'pay panel: the chip is opaque, not a wash', `opacity ${st.op}`);
      // The chip has to survive the RED panel behind it, which is the whole
      // reason it carries its own background rather than being coloured text.
      ok(contrast(rgb(st.bg), rgb(st.panelBg)) >= 3, 'pay panel: the chip stands off the red panel',
        `${contrast(rgb(st.bg), rgb(st.panelBg)).toFixed(2)}:1 vs ${st.panelBg}`);
      const box = await panelChip.boundingBox();
      ok(box && box.width > 0, 'pay panel: the chip has a real box',
        box ? `${Math.round(box.width)}×${Math.round(box.height)}` : 'none');
    }

    // The chip must not eat the address it points at — the value row truncates.
    const addrEl = page.locator('.display').filter({ hasText: /@/ }).first();
    const addr = await addrEl.innerText().catch(() => '');
    const clipped = await addrEl.evaluate(el => el.scrollWidth > el.clientWidth + 1).catch(() => false);
    ok(/@/.test(addr) && !clipped, 'pay panel: the address is fully visible', addr);

    await ctx.close();
  }

  await browser.close();
  console.log(`\n${fail ? 'FAILED' : 'PASSED'}  ${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
