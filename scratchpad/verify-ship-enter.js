// Does Enter actually buy the label in the Ship modal?
//
// Owner via Kristine, 2026-10-30: "when I hit the ship button and the window
// pops up, is it possible to make it so that when I hit the enter button on my
// keyboard it clicks the 'buy label' button?"
//
// 🔴 **What ONLY a browser can answer, and why this is not optional for this
// change.** Every other guard here reads source. Three of the things that
// decide whether the key works are facts about the live DOM:
//   1. WHERE FOCUS IS after the Ship click. Chrome focuses a clicked button,
//      so without the dialog taking focus `focusConsumesEnter` suppresses the
//      shortcut and the feature silently does nothing — on the browser it is
//      used in. Nothing static can see that.
//   2. Whether the key fires the buy ONCE. A focused button is activated by
//      the browser as the keydown's own default action, AFTER this listener
//      has run, so a wrong focus rule is a label bought twice.
//   3. Whether Enter in the tracking box, or with the address editor open,
//      stays out of the way.
//
// 🔴 **The buy is stubbed and COUNTED.** `/api/admin/shipping` answers with a
// fake label; the count of `action: 'buy'` POSTs is what every assertion reads.
// A real purchase is obviously out of the question, and counting the request is
// the only thing that distinguishes "fired once" from "fired twice".
//
// ⚠️ The admin session is seeded into sessionStorage (NOT localStorage — the
// `adminClient.ts` trap), and the `**/api/admin/**` catch-all must be
// registered BEFORE the specific stubs: Playwright tries the last-registered
// route first.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 3123;

const ORDER = {
  id: 1, order_number: 'ORD-SHIP0001', created_at: '2026-10-29T18:00:00Z',
  name: 'Jordan Marchetti', email: 'b@example.com', payment_method: 'card',
  subtotal: 200, shipping: 18.98, tax: 13.13, total: 238.13,
  payment_status: 'paid', fulfillment_status: 'unfulfilled',
  shipping_method: 'Canada Post · Xpresspost',
  items: [{ id: 'berry-cherry-15', qty: 1, pack: 100 }],
  address: { street: '123 Main St', city: 'Nanaimo', province: 'BC', postal: 'V9T 5V3', phone: '2505550134' },
};

const RATES = [
  { provider: 'shippo', id: 'r_cp_xp', carrier: 'Canada Post', service: 'Xpresspost', amount: 18.98, currency: 'CAD', days: 3 },
  { provider: 'clickship', id: 'r_pur', carrier: 'Purolator', service: 'Express', amount: 22.4, currency: 'CAD', days: 2 },
  { provider: 'clickship', id: 'r_ups', carrier: 'UPS', service: 'Standard', amount: 15.35, currency: 'CAD', days: 4 },
];

let fails = 0;
const ok = (c, msg, extra = '') => { console.log(`  ${c ? '✓' : '✗'} ${msg}${extra ? ' — ' + extra : ''}`); if (!c) fails++; };

/**
 * A fresh page with the Ship modal open on ORD-SHIP0001.
 *
 * `buys` counts label purchases; `ratesHits` counts quote requests, so a
 * mutant that fires "Get rates" from the key shows up as a count rather than
 * as nothing happening.
 */
async function openModal(b, { rates = false } = {}) {
  const page = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  const counts = { buys: 0, rateReqs: 0 };

  await page.addInitScript(() => {
    sessionStorage.setItem('7oh_admin_key', 'x');
    sessionStorage.setItem('7oh_admin_owner', '1');
    sessionStorage.setItem('7oh_admin_perms', JSON.stringify(['overview', 'orders']));
  });

  // Catch-all FIRST — Playwright tries the last-registered route first.
  await page.route('**/api/**', r => r.fulfill({ json: {} }));
  await page.route('**/api/orders**', r => r.fulfill({ json: { orders: [ORDER] } }));
  await page.route('**/api/admin/shipping', async r => {
    const body = JSON.parse(r.request().postData() || '{}');
    if (body.action === 'rates') {
      counts.rateReqs++;
      return r.fulfill({ json: { rates: RATES } });
    }
    if (body.action === 'buy') {
      counts.buys++;
      // `labelUrl` is what gates the auto-print path in `buyRate`; without it
      // the print branch never runs and case 9 below cannot see anything.
      return r.fulfill({ json: { tracking_number: '1028972140765275', carrier: 'Canada Post', saved: true, labelUrl: 'https://example.com/l.pdf' } });
    }
    return r.fulfill({ json: {} });
  });

  await page.goto(`http://localhost:${PORT}/admin#orders`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  // ⚠️ Clicked with a real mouse, deliberately: focusing the Ship button is
  // precisely the condition the dialog's own focus has to overcome.
  await page.locator('button', { hasText: /^Ship$/ }).first().click();
  await page.locator('h3', { hasText: 'Ship order' }).waitFor({ timeout: 5000 });

  if (rates) {
    await page.locator('button', { hasText: /^Get rates$/ }).click();
    await page.locator('text=CUSTOMER’S CHOICE, text=CUSTOMER\'S CHOICE').first()
      .waitFor({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
  }
  return { page, counts };
}

const focused = page => page.evaluate(() => {
  const el = document.activeElement;
  return el ? `${el.tagName}${el.getAttribute('role') ? `[${el.getAttribute('role')}]` : ''}` : 'none';
});

(async () => {
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });

  // ── 1. The owner's own case: Ship, then Enter, before any rates ──────────
  {
    console.log(`\n${'='.repeat(62)}\n  1. Ship → Enter, with the customer's service on the shortcut\n${'='.repeat(62)}`);
    const { page, counts } = await openModal(b);
    const f = await focused(page);
    ok(f === 'DIV[dialog]', 'the dialog took focus, not the Ship button', f);

    const shortcut = await page.locator('button', { hasText: /^Buy label$/ }).count();
    ok(shortcut === 1, 'the "Buy label" shortcut is on screen', `${shortcut}`);

    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    ok(counts.buys === 1, '🔴 Enter bought the label — ONCE', `${counts.buys} buy request(s)`);
    ok(counts.rateReqs === 1, 'it quoted once to do it (the shortcut re-quotes by design)', `${counts.rateReqs}`);
    await page.close();
  }

  // ── 2. A focused button keeps its OWN action ─────────────────────────────
  {
    console.log(`\n${'='.repeat(62)}\n  2. Enter on a focused button does that button's job\n${'='.repeat(62)}`);
    const { page, counts } = await openModal(b);
    await page.locator('button', { hasText: /^Buy label$/ }).focus();
    ok(await focused(page) === 'BUTTON', 'the shortcut is focused');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    ok(counts.buys === 1, 'the shortcut still buys exactly once', `${counts.buys} buy request(s)`);
    await page.close();

    // 🔴 THE CASE THAT JUSTIFIES THE RULE, and it is not the double-fire the
    // obvious reading predicts. The handler calls `preventDefault()`, which
    // CANCELS the focused button's own activation — so without the focus check
    // Enter on "Mark as shipped" does not fulfil the order, it BUYS A LABEL
    // instead. Measured here rather than reasoned about; the first version of
    // the comment in `shipModalEnter.ts` got it the wrong way round.
    const { page: p2, counts: c2 } = await openModal(b);
    let patched = 0;
    await p2.route('**/api/orders**', r => {
      if (r.request().method() === 'PATCH') { patched++; return r.fulfill({ json: { ok: true } }); }
      return r.fulfill({ json: { orders: [ORDER] } });
    });
    // The manual form is open by default while no rates are loaded.
    await p2.locator('button', { hasText: /^Mark as shipped$/ }).focus();
    p2.once('dialog', d => d.accept()); // the no-tracking confirm
    await p2.keyboard.press('Enter');
    await p2.waitForTimeout(900);
    ok(c2.buys === 0, '🔴 Enter on "Mark as shipped" bought NO label', `${c2.buys}`);
    ok(patched === 1, 'it marked the order shipped, which is what the button says', `${patched} PATCH`);
    await p2.close();
  }

  // ── 3. A text field keeps the key ────────────────────────────────────────
  {
    console.log(`\n${'='.repeat(62)}\n  3. Enter inside a field buys nothing\n${'='.repeat(62)}`);
    const { page, counts } = await openModal(b);
    // The manual form is open by default while no rates are loaded.
    const tn = page.locator('input[placeholder*="racking"], input').last();
    await tn.click();
    await tn.type('1028972140765275');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    ok(counts.buys === 0, '🔴 typing a tracking number and pressing Enter bought nothing', `${counts.buys}`);
    await page.close();
  }

  // ── 4. The address editor suppresses it ──────────────────────────────────
  {
    console.log(`\n${'='.repeat(62)}\n  4. Enter while the address is being corrected\n${'='.repeat(62)}`);
    const { page, counts } = await openModal(b);
    await page.locator('button', { hasText: /^Edit$/ }).first().click();
    await page.locator('text=Delivery address').waitFor({ timeout: 4000 });
    // Focus is nowhere in particular: the Edit button that was clicked has
    // been replaced, so it falls back to the body. This is the hole.
    await page.evaluate(() => document.body.focus());
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    ok(counts.buys === 0, '🔴 bought nothing while the address editor is open', `${counts.buys}`);

    // And it comes back once the editor is closed.
    // ⚠️ Scoped to the editor's own row. There are TWO Cancels on screen and
    // the LAST one is the modal's — clicking that closes the whole dialog, so
    // the re-check below measured a modal that was no longer open and reported
    // a working feature as broken.
    await page.locator('button', { hasText: /^Save address$/ })
      .locator('xpath=following-sibling::button[1]').click();
    await page.waitForTimeout(300);
    await page.evaluate(() => document.body.focus());
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    ok(counts.buys === 1, 'and works again after Cancel', `${counts.buys}`);
    await page.close();
  }

  // ── 5. Rates loaded, collapsed to the customer's service ─────────────────
  {
    console.log(`\n${'='.repeat(62)}\n  5. Rates loaded — one Buy row, then the full list\n${'='.repeat(62)}`);
    const { page, counts } = await openModal(b, { rates: true });
    const buys = await page.locator('button', { hasText: /^Buy$/ }).count();
    const shortcut = await page.locator('button', { hasText: /^Buy label$/ }).count();
    ok(buys === 1, 'collapsed to the customer’s own service', `${buys} Buy button(s)`);
    ok(shortcut === 0, 'the shortcut is hidden once that row is showing', `${shortcut}`);

    await page.evaluate(() => document.body.focus());
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    ok(counts.buys === 1, '🔴 Enter bought the single visible rate', `${counts.buys}`);
    await page.close();
  }

  {
    console.log(`\n${'='.repeat(62)}\n  6. "Ship a different service" expanded — Enter must do NOTHING\n${'='.repeat(62)}`);
    const { page, counts } = await openModal(b, { rates: true });
    await page.locator('button', { hasText: /Ship a different service/ }).click();
    await page.waitForTimeout(300);
    const buys = await page.locator('button', { hasText: /^Buy$/ }).count();
    ok(buys === RATES.length, 'every rate is offered', `${buys}`);

    await page.evaluate(() => document.body.focus());
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    // A choice is being made. Answering it with a keystroke ships something
    // other than what was sold.
    ok(counts.buys === 0, '🔴 bought nothing while several services are offered', `${counts.buys}`);
    await page.close();
  }

  // ── 7. A held key must not buy twice ─────────────────────────────────────
  {
    console.log(`\n${'='.repeat(62)}\n  7. A HELD Enter buys once\n${'='.repeat(62)}`);
    const { page, counts } = await openModal(b);
    await page.keyboard.down('Enter');
    await page.waitForTimeout(700);
    await page.keyboard.up('Enter');
    await page.waitForTimeout(900);
    ok(counts.buys === 1, '🔴 autorepeat did not fire a second purchase', `${counts.buys}`);
    await page.close();
  }

  // ── 8. A modifier is somebody else's shortcut ────────────────────────────
  {
    console.log(`\n${'='.repeat(62)}\n  8. ⌘⏎ / Ctrl+⏎ are not this\n${'='.repeat(62)}`);
    const { page, counts } = await openModal(b);
    for (const m of ['Control', 'Meta', 'Shift', 'Alt']) {
      await page.keyboard.press(`${m}+Enter`);
      await page.waitForTimeout(200);
    }
    ok(counts.buys === 0, '🔴 no modifier combination bought a label', `${counts.buys}`);
    await page.close();
  }

  // ── 9. The handler reads the LATEST print preference ─────────────────────
  {
    console.log(`\n${'='.repeat(62)}\n  9. Untick "open the print dialog", then press Enter\n${'='.repeat(62)}`);
    // 🔴 THE STALE-CLOSURE CASE, and the only one that can see it. The tickbox
    // lives INSIDE this modal and `autoPrint` was not in the keydown effect's
    // dependency array — so before the ref, pressing Enter called a `buyRate`
    // closure still holding the value from whenever the effect last
    // re-registered. The label bought correctly either way; what was wrong is
    // that the print dialog did the opposite of what the box said.
    //
    // It is observed by COUNTING requests to the label proxy, because that is
    // the only externally visible consequence of `autoPrint`.
    const { page, counts } = await openModal(b, { rates: true });
    let labelFetches = 0;
    await page.route('**/api/admin/label**', r => { labelFetches++; return r.fulfill({ status: 404, json: {} }); });

    // ⚠️ Scoped by its LABEL, never by index. The Orders table behind the modal
    // carries a bulk-select checkbox per row, so `input[type=checkbox]`.first()
    // picks one of those — it unticks nothing visible, autoPrint stays on, and
    // the case reports a failure that is entirely the script's own. Same trap
    // `verify-ship-address.js` already records for the date inputs.
    const tick = page.locator('label', { hasText: /Open the print dialog/ }).locator('input[type="checkbox"]');
    await tick.waitFor({ timeout: 4000 });
    ok(await tick.isChecked(), 'the print tickbox starts ON (its documented default)');
    await tick.uncheck();
    ok(!(await tick.isChecked()), 'it is unticked');

    // ⚠️ Focus is still ON the checkbox here, and Enter must do nothing — the
    // key belongs to whatever is focused. Worth asserting rather than stepping
    // around: it is `focusConsumesEnter` doing its job on a real control.
    // (`document.body.focus()` is a no-op while a focusable element still
    // holds focus, which is why the earlier cases could use it — their clicked
    // button had been removed from the DOM.)
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    ok(counts.buys === 0, 'Enter on the focused tickbox bought nothing', `${counts.buys}`);

    // Now blur it, as clicking neutral space in the dialog would.
    await page.evaluate(() => (document.activeElement instanceof HTMLElement) && document.activeElement.blur());
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1200);
    ok(counts.buys === 1, 'Enter still bought the label', `${counts.buys}`);
    ok(labelFetches === 0, '🔴 it did NOT open the print dialog — the fresh value was used', `${labelFetches} label fetch(es)`);
    await page.close();
  }

  await b.close();
  console.log(`\n${fails ? `✗ ${fails} FAILED` : '✓ all assertions passed'}\n`);
  process.exit(fails ? 1 : 0);
})();
