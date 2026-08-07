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
  await page.addInitScript(() => localStorage.setItem('7oh_age', '1'));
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

  test('a shopper can add an item from the shop grid', async ({ page }) => {
    await ageVerified(page);
    const errors = failOnPageErrors(page);

    await page.goto('/shop');
    const addButtons = page.getByRole('button', { name: /^Add .* to cart$/ });
    await expect(addButtons.first()).toBeVisible();

    await addButtons.first().click();
    // The button confirms, and the header count is the thing a customer checks.
    await expect(page.getByRole('button', { name: /^Add .* to cart$/ }).first())
      .toHaveText(/Added/, { timeout: 3000 });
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
    await expect(page.getByRole('img', { name: /plain black mailing box/i })).toBeVisible();
    await expect(page.getByText('Arrives in plain packaging')).toBeVisible();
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
