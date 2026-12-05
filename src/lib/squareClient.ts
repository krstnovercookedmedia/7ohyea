/**
 * The BROWSER half of Square card payments — config only, no secrets.
 *
 * 🔴 **This file must never read `SQUARE_ACCESS_TOKEN`.** The browser needs
 * only the application id and the location id, both of which are public by
 * design: they identify which merchant is being paid, not permission to take
 * money. The token lives in `squarePayment.ts`, which is server-only and is
 * pinned as such. Same split as `uploadKey.ts` vs `upload.ts`.
 *
 * ⚠️ **Import-free**, like `shippingRates.ts` / `fx.ts` / `paymentMethod.ts`:
 * the cart is a client component and reads this, so anything pulled in here
 * ships to every visitor.
 */

export type SquareClientConfig = {
  applicationId: string;
  locationId: string;
  /** Sandbox unless explicitly production — see squarePayment.ts. */
  sandbox: boolean;
  /** Both ids present. The form must not render otherwise. */
  ready: boolean;
  /**
   * The on-page card form is explicitly switched ON.
   *
   * 🔴 **Its own variable, because the environment flag was doing TWO jobs and
   * they have to move independently.** The SDK was switched off on 2026-12-01
   * by setting `NEXT_PUBLIC_SQUARE_ENVIRONMENT` to `sandbox` — which also
   * points `squareApiBase()` at `connect.squareupsandbox.com`. So every
   * server-side Square call (a per-order payment link, the payment sweep that
   * reconciles one) answers 401 against the production token, and the only way
   * to make them work was to set the environment back to `production`, which
   * would have put the card form back on the live storefront in the same
   * edit — the exact thing that was asked to be turned off.
   *
   * ⚠️ **Default OFF.** The state that was asked for is what an unset variable
   * gives, so nobody has to remember a step to stay safe. Set
   * `NEXT_PUBLIC_SQUARE_CARD_FORM=on` to bring it back.
   */
  formEnabled: boolean;
};

/**
 * 🔴 The SDK script differs by environment, and loading the wrong one fails in
 * the least helpful way available: the sandbox script will not tokenize a card
 * for a production application and vice versa, and the error surfaces as a
 * generic initialisation failure with nothing naming the cause.
 */
export function squareSdkUrl(sandbox: boolean): string {
  return sandbox
    ? 'https://sandbox.web.squarecdn.com/v1/square.js'
    : 'https://web.squarecdn.com/v1/square.js';
}

export function squareClientConfig(): SquareClientConfig {
  // Trimmed for the same reason the server half trims: Vercel keeps a pasted
  // trailing newline without showing it, and an application id with one
  // produces an initialisation error that reads like a wrong id.
  const applicationId = (process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID || '').trim();
  const locationId = (process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID || '').trim();
  const sandbox = (process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT || '').trim().toLowerCase() !== 'production';
  // ⚠️ An ALLOW-LIST of affirmatives, never `!== 'off'`. An unset variable, a
  // typo and a pasted newline must all mean OFF — the direction where the
  // worst outcome is a customer seeing the hosted link they see today.
  const raw = (process.env.NEXT_PUBLIC_SQUARE_CARD_FORM || '').trim().toLowerCase();
  const formEnabled = raw === 'on' || raw === 'true' || raw === '1' || raw === 'yes';
  return { applicationId, locationId, sandbox, formEnabled, ready: !!applicationId && !!locationId };
}

/**
 * 🔴 **THE GUARD THAT STOPS FAKE MONEY LOOKING LIKE REAL MONEY.**
 *
 * Sandbox credentials take no money and Square still answers `COMPLETED`, so
 * with the form live on the real storefront a customer would "pay" with a test
 * card, the order would be marked paid, points awarded, a receipt sent — and
 * nothing would have been charged. That is worse than the card form simply not
 * existing, because every downstream screen says the money arrived.
 *
 * So the form refuses to render on the live storefront unless the environment
 * is production. Previews and localhost may use sandbox freely, which is how
 * it gets tested.
 *
 * ⚠️ `host` is passed in rather than read here, so this stays testable and so
 * a server render cannot disagree with the browser about what it is.
 */
export const LIVE_HOSTS = ['7ohyea.ca', 'www.7ohyea.ca', '7ohyea.com', 'www.7ohyea.com'];

export function squareFormAllowed(cfg: SquareClientConfig, host: string): boolean {
  if (!cfg.ready) return false;
  // 🔴 Checked FIRST and on every host, previews included. The switch means
  // "this storefront does not take cards on its own page"; a preview that
  // quietly did would be a card form nobody expects to exist, and the point of
  // the flag is that there is one answer rather than one per environment.
  if (!cfg.formEnabled) return false;
  const h = (host || '').toLowerCase().split(':')[0];
  const isLive = LIVE_HOSTS.includes(h);
  // Sandbox anywhere but the live storefront; production anywhere.
  return cfg.sandbox ? !isLive : true;
}

/**
 * Why the form is not being shown, for the one screen that should say so.
 *
 * ⚠️ Never shown to a customer — they see the existing payment link instead,
 * which works. Exported for `/admin/dev`, where "the card form is not
 * appearing" otherwise has no answer at all — ⚠️ **nothing renders it yet**,
 * so today it is read only by its tests. Said plainly because a comment
 * asserting behaviour the code does not have has cost this repo four rounds
 * of diagnosis already.
 */
export function squareFormBlockedReason(cfg: SquareClientConfig, host: string): string | null {
  if (squareFormAllowed(cfg, host)) return null;
  if (!cfg.applicationId) return 'NEXT_PUBLIC_SQUARE_APPLICATION_ID is not set';
  if (!cfg.locationId) return 'NEXT_PUBLIC_SQUARE_LOCATION_ID is not set';
  // Named before the sandbox reason: with the form switched off the
  // environment is free to be production for the server-side link and sweep,
  // so "sandbox credentials" would be the wrong explanation and would send
  // somebody to change the wrong variable.
  if (!cfg.formEnabled) return 'NEXT_PUBLIC_SQUARE_CARD_FORM is not on — the hosted payment link is in use instead';
  return 'sandbox credentials are never used on the live storefront';
}
