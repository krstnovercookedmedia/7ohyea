/**
 * The popup's first-order offer — the numbers and the words, in one place.
 *
 * Owner's to-do, 2026-10-22: "Timed or exit-intent popup with a first-order
 * code (one code per email)". Asked for the size, the owner had no preference,
 * so it is the recommended 10% — and it lives HERE so changing it is one line,
 * with the popup, the email and the discount row all reading the same figure.
 *
 * 🔴 This is the ONE place on the site allowed to promise a first-order
 * discount, because it is the one place that mints a real code for it. The
 * newsletter panel, the checkout box and the welcome email are all pinned
 * against promising one (`signupCopy.ts`, `subscribeEmail.test.ts`): a "10%
 * off" there would be a promise with no code behind it.
 *
 * Import-free: the popup is a client component.
 */

/** Percent off the first order. Change it here and nowhere else. */
export const WELCOME_OFFER_PERCENT = 10;

/** Days the emailed code stays valid. */
export const WELCOME_OFFER_DAYS = 30;

/** Every welcome code starts with this, so checkout can recognise one. */
export const WELCOME_CODE_PREFIX = 'WELCOME-';

/** Seconds on site before the popup may appear on a phone (no exit intent there). */
export const WELCOME_POPUP_DELAY_S = 25;

/** Once closed, it stays away this long. */
export const WELCOME_POPUP_SNOOZE_DAYS = 14;

export const WELCOME_POPUP_COPY = {
  eyebrow: 'First order?',
  heading: `Get ${WELCOME_OFFER_PERCENT}% off your first order`,
  body: `Join the list and we'll email you a one-time code for ${WELCOME_OFFER_PERCENT}% off. Plus subscriber-only deals and restock alerts after that.`,
  fine: `One code per email, for a first order only. Valid ${WELCOME_OFFER_DAYS} days. Unsubscribe any time.`,
  done: 'Check your inbox — your code is on its way.',
  existing: "You're on the list. This code is for first orders, and it looks like you've ordered with us before — thanks for coming back.",
  used: "You're on the list. The first-order code for this address has already been used.",
};

export function isWelcomeCode(code: unknown): boolean {
  return typeof code === 'string' && code.trim().toUpperCase().startsWith(WELCOME_CODE_PREFIX);
}
