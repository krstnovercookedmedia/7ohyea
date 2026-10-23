import { test, expect } from '@playwright/test';

/**
 * The chat widget, at phone width.
 *
 * Most traffic is mobile, and the widget goes full-screen there, which makes it
 * the one component where a layout mistake fills the display rather than
 * occupying a corner of it. The regression below shipped and was invisible on a
 * desktop panel small enough to read as "a form".
 */

test.describe('chat widget', () => {
  test.beforeEach(async ({ page }) => {
    // Snooze the first-order popup too, or it can cover the chat button.
    await page.addInitScript(() => {
      localStorage.setItem('7oh_age', '1');
      localStorage.setItem('7oh_welcome_snooze', String(Date.now()));
    });
    await page.goto('/');
    await page.getByRole('button', { name: /open chat/i }).click();
  });

  test('answers a question without leaving the panel', async ({ page }) => {
    await page.getByRole('button', { name: 'Shipping cost?', exact: true }).click();
    // The answer comes from site_content when the database is reachable and from
    // DEFAULT_FAQS otherwise, so assert on the part both versions share.
    await expect(page.getByText(/ships tracked from within Canada/i)).toBeVisible();
  });

  test('keeps the conversation when you ask for a human', async ({ page }) => {
    // The bug this pins: tapping "Message our team" swapped the message list for
    // an empty one. The greeting, the question just asked and the answer just
    // given were all removed from the DOM — leaving, at full-screen mobile,
    // about two thirds of the display blank above the fields, and throwing away
    // the context the visitor is writing in about.
    await page.getByRole('button', { name: 'Shipping cost?', exact: true }).click();
    await expect(page.getByText(/ships tracked from within Canada/i)).toBeVisible();

    await page.getByRole('button', { name: /Message our team/i }).click();

    await expect(page.getByText('Tell us who you are', { exact: false })).toBeVisible();
    await expect(page.getByText(/Questions about products/i)).toBeVisible();
    await expect(page.getByText(/ships tracked from within Canada/i)).toBeVisible();

    // The chips and the call to action are the one part that should NOT survive:
    // they are how you got here, and re-offering them under a half-filled form
    // is noise.
    await expect(page.getByRole('button', { name: /Message our team/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Track my order', exact: true })).toHaveCount(0);
  });

  test('does not overflow the viewport', async ({ page }) => {
    await page.getByRole('button', { name: 'Shipping cost?', exact: true }).click();
    await page.getByRole('button', { name: /Message our team/i }).click();
    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `chat panel scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(1);
  });
});
