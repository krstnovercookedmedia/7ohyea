import { test, expect, type Page } from '@playwright/test';

/**
 * The buying journey, end to end, short of actually placing the order.
 *
 * Every one of the 257 unit tests checks a pure function. None of them can tell
 * you whether a customer can put something in a basket and reach a payment
 * screen — which is why bugs like a dead "add to cart", a cart total that jumped
 * at checkout, and a shipping promise the checkout couldn't keep all shipped
 * without a single test going red.
 *
 * Stops before submitting. Placing an order needs Supabase credentials, writes a
 * row, reserves stock and sends mail; a smoke test must not do any of that. The
 * server-side pricing that runs after submit is already covered by
 * checkout.test.ts.
 */

const CART_KEY = '7oh-cart';

/** Skip the age gate. Its own behaviour is asserted separately below. */
async function ageVerified(page: Page) {
  // …and snooze the first-order popup. It is timed at 25s from the session's
  // first page and the shop-grid journey already takes ~24s here, so without
  // this the suite goes flaky the day it gets one second slower — a modal
  // swallowing the next click, which reads as checkout being broken. The popup
  // has its own tests (signupGrowth.test.ts, scratchpad/verify-signups.js).
  await page.addInitScript(() => {
    localStorage.setItem('7oh_age', '1');
    localStorage.setItem('7oh_welcome_snooze', String(Date.now()));
  });
}

/** Seed the basket directly for tests that aren't about adding to it. */
async function seedCart(page: Page, items: { id: string; qty: number }[]) {
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key as string, value as string),
    [CART_KEY, JSON.stringify({ state: { items: items.map(i => ({ ...i, pack: 1 })) }, version: 0 })],
  );
}

/** Fails the test on a page error or a console error, not just a bad assertion. */
function failOnPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    // Next's own image-optimisation warnings and favicon 404s are noise in a
    // build with no remote assets configured; a React crash is not.
    const t = m.text();
    if (/favicon|Failed to load resource/i.test(t)) return;
    // 🔴 Vercel Web Analytics does not exist under `next start`, and
    // `X-Content-Type-Options: nosniff` is what makes its absence audible.
    // `<Analytics/>` injects a tag for `/_vercel/insights/script.js`, a route
    // the Vercel edge serves and this server does not — so the 404 comes back
    // as `text/plain` and nosniff correctly refuses to execute it. Measured off
    // the live edge 2026-12-07: production serves that file as
    // `application/javascript; charset=utf-8`, so it loads there and this can
    // only ever fire locally.
    //
    // ⚠️ Scoped to that ONE path AND the MIME-type reason, deliberately. A
    // nosniff refusal of any script of OUR OWN is a real fault — it would mean
    // a chunk being served with the wrong type — and must still fail this
    // suite. Do not widen this to `/Refused to execute/`.
    if (t.includes('/_vercel/insights/') && /MIME type/i.test(t)) return;
    errors.push(`console: ${t}`);
  });
  return errors;
}

test.describe('storefront smoke', () => {
  test('age gate blocks first-time visitors and lets them through', async ({ page }) => {
    // The gate is a fixed overlay on top of content that always renders, so
    // "is it visible" is the only meaningful check — the markup is there either
    // way. This is the arrangement that made the site server-render at all.
    await page.goto('/');
    const gate = page.locator('.age-gate');
    await expect(gate).toBeVisible();

    await page.getByRole('button', { name: /19 or older/i }).click();
    await expect(gate).toBeHidden();

    // And it stays passed on the next navigation.
    await page.goto('/shop');
    await expect(page.locator('.age-gate')).toBeHidden();
  });

  test('a shopper can add an item, browsing from the shop grid', async ({ page }) => {
    // 🔴 The card is BROWSE-ONLY since 2026-09-06 — image, title and button all
    // go to the product page, because every product is sold by a pack size
    // chosen there and a card could only ever add a quantity nobody picked.
    // So the journey from the grid now runs *through* that page, and this test
    // walks it rather than asserting a button the grid deliberately no longer
    // has. It had been red since that change; a permanently-failing suite is
    // one nobody reads, and this is the only check that a customer can put
    // something in a basket at all.
    // Measured at ~23s of the default 30s here, almost all of it spent
    // retrying through the grid's re-render, so a slower CI box would flake on
    // the budget rather than on the site. Tripled rather than tuned.
    test.slow();
    await ageVerified(page);
    const errors = failOnPageErrors(page);

    await page.goto('/shop');
    // Named per product on purpose ("View details" repeated down a grid of 25
    // tells a screen-reader user nothing), so match the prefix.
    const view = page.getByRole('link', { name: /^View details for / }).first();
    await expect(view).toBeVisible();
    // Retried, because /shop seeds the built-in catalogue and re-renders the
    // whole grid when /api/products resolves — which in the sandbox is ~7s in,
    // long after the first card is clickable. A click that lands on a node
    // React then replaces is simply lost, and presents as the link being dead.
    await expect(async () => {
      await view.click();
      await page.waitForURL(/\/product\//, { timeout: 3000 });
    }).toPass({ timeout: 25000 });

    // ⚠️ Located by CSS, not by accessible name. This button's name IS its
    // label, and the label is what changes on success — a `getByRole` name
    // filter therefore stops matching the moment the click works, so it can
    // only ever report the button as missing or as unchanged. That reads as a
    // dead Add to cart, which is precisely the bug this test exists to catch.
    // The mobile sticky bar has its own button; `.buy-row` is the inline one.
    const add = page.locator('.buy-row button.btn-primary');
    await expect(add).toHaveText(/^Add to cart · \$/);
    await add.click();

    // The button confirms — for 1400ms — and the cart count is the thing a
    // customer actually checks.
    await expect(add).toHaveText(/Added to cart/, { timeout: 1200 });
    await expect(page.getByRole('link', { name: /cart/i }).first()).toContainText('1');

    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('the cart withholds shipping and tax until there is an address', async ({ page }) => {
    // The regression this pins: the cart used to fold a flat $12 guess into the
    // total, so a $3.50 basket showed $15.50 and then became $25.26 at checkout.
    await ageVerified(page);
    await seedCart(page, [{ id: 'berry-cherry-15', qty: 2 }]);
    const errors = failOnPageErrors(page);

    await page.goto('/cart');
    await expect(page.getByText('Order summary')).toBeVisible();

    const summary = page.locator('.cart-summary-card');
    await expect(summary).toContainText('Calculated at checkout');
    await expect(summary).toContainText('Total before shipping & tax');

    // Subtotal and total must agree while shipping and tax are unknown.
    const subtotal = await summary.getByText(/^\$\d+\.\d{2}$/).first().textContent();
    await expect(summary).toContainText(String(subtotal).trim());

    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('the discreet-packaging panel is present before payment', async ({ page }) => {
    await ageVerified(page);
    await seedCart(page, [{ id: 'berry-cherry-15', qty: 1 }]);
    await page.goto('/cart');
    // The illustration was redrawn as the real 6x9 bubble mailer, and the
    // headline narrowed to "discreet plain packaging" — both deliberate, and
    // both left this assertion matching copy the site no longer carries.
    await expect(page.getByRole('img', { name: /plain black bubble mailer/i })).toBeVisible();
    await expect(page.getByText('Arrives in discreet plain packaging')).toBeVisible();
  });

  test('a shopper reaches the payment step with an address entered', async ({ page }) => {
    await ageVerified(page);
    await seedCart(page, [{ id: 'berry-cherry-15', qty: 1 }]);
    const errors = failOnPageErrors(page);

    await page.goto('/cart?checkout=1');

    // Wait for the checkout step itself rather than a fixed delay — the cart
    // hydrates from localStorage before it can advance.
    await expect(page.getByText('Shipping information')).toBeVisible();

    await page.getByPlaceholder('Your name').fill('Test Person');
    await page.getByPlaceholder('you@email.com').fill('test@example.com');
    await page.getByPlaceholder('123 Main Street').fill('7777 Ethel Street');
    // No .catch() swallowing here: a selector that stops matching is exactly the
    // regression this test exists to catch, so it must fail loudly.
    await page.locator('select').first().selectOption('ON');

    // Payment options are the end of the journey we assert; submitting is not.
    await expect(page.getByText('Credit / Debit card')).toBeVisible();
    await expect(page.getByText('Interac e-Transfer')).toBeVisible();

    // Statement name must be visible before paying, not after.
    await expect(page.locator('body')).toContainText('Ember Peaks');

    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('e-Transfer shows the red memo notice and holds Place order until it is ticked', async ({ page }) => {
    await ageVerified(page);
    await seedCart(page, [{ id: 'berry-cherry-15', qty: 1 }]);
    await page.goto('/cart?checkout=1');
    await expect(page.getByText('Shipping information')).toBeVisible();

    // Not shown for the default method.
    await expect(page.getByText('DO NOT WRITE ANY MENTION OF 7OH')).toHaveCount(0);

    await page.getByText('Interac e-Transfer').first().click();
    await expect(page.getByText('DO NOT WRITE ANY MENTION OF 7OH')).toBeVisible();

    const tick = page.getByRole('checkbox', { name: /I WILL NOT WRITE 7OH/ });
    await expect(tick).toBeVisible();
    await expect(tick).not.toBeChecked();
    // Held while unticked (the button is also held by the quote in this
    // sandbox, so only the unticked half is asserted here).
    await expect(page.locator('button.btn-primary', { hasText: /Checking shipping|Tick the red box|Place order/ }).last()).toBeDisabled();

    // Switching to card hides it again.
    await page.getByText('Credit / Debit card').first().click();
    await expect(page.getByText('DO NOT WRITE ANY MENTION OF 7OH')).toHaveCount(0);
  });

  test('no page scrolls sideways', async ({ page }) => {
    // Cheap, and it catches the whole family of overflow bugs this project keeps
    // producing. Note it cannot see a cell overflowing INSIDE a card that clips
    // its own content — that needs a per-element check, as CLAUDE.md records.
    await ageVerified(page);
    for (const path of ['/', '/shop', '/cart', '/legality', '/reviews', '/shipping']) {
      await page.goto(path);
      const overflow = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} scrolls horizontally by ${overflow}px`).toBeLessThanOrEqual(1);
    }
  });
});
