import { WELCOME_POPUP_DELAY_S, WELCOME_POPUP_SNOOZE_DAYS } from './welcomeOfferCopy';

/**
 * WHEN the first-order popup may appear — pure, so it can be tested without a
 * browser. `WelcomePopup.tsx` gathers the inputs and does what this says.
 *
 * The owner asked for "timed or exit-intent", and a popup is the most
 * annoying thing a storefront can do, so every rule below is about NOT
 * showing it:
 *
 * - 🔴 Never before the AGE GATE is passed. The gate is already an overlay on
 *   a first visit; a second one on top of it is two things to dismiss before
 *   anyone sees a product — the reason the site notice is a bar, not a modal.
 * - 🔴 Never on the pages where somebody is paying or managing an order —
 *   `/cart` (checkout lives there), `/checkout`, `/pay`, `/account`. A modal
 *   over a payment screen is how a sale is lost on the last step.
 * - Never for someone this browser has already seen subscribe, and never again
 *   for `WELCOME_POPUP_SNOOZE_DAYS` after it was closed.
 * - At most once per browser session, so navigating does not re-trigger it.
 * - TIMED for everyone (`WELCOME_POPUP_DELAY_S` since the session began, not
 *   since this page loaded — a shopper clicking through five products should
 *   not have the clock reset five times); EXIT INTENT additionally on a
 *   desktop pointer, where a cursor leaving through the top edge means
 *   something. A phone has no such signal, which is why the timer exists.
 */

export const POPUP_KEYS = {
  /** localStorage: ms timestamp of the last close. */
  snoozedAt: '7oh_welcome_snooze',
  /** sessionStorage: '1' once shown this session. */
  shownThisSession: '7oh_welcome_shown',
  /** sessionStorage: ms timestamp when this session's clock started. */
  sessionStart: '7oh_session_start',
} as const;

const NEVER_ON = ['/cart', '/checkout', '/pay', '/account', '/admin'];

export function pathAllowsPopup(pathname: string | null | undefined): boolean {
  const p = pathname || '/';
  return !NEVER_ON.some(prefix => p === prefix || p.startsWith(`${prefix}/`));
}

export interface PopupState {
  pathname: string | null | undefined;
  ageVerified: boolean;
  subscribed: boolean;
  shownThisSession: boolean;
  /** ms timestamp of the last close, or null. */
  snoozedAt: number | null;
  now: number;
}

/** May the popup be armed on this page at all? */
export function popupEligible(s: PopupState): boolean {
  if (!s.ageVerified || s.subscribed || s.shownThisSession) return false;
  if (!pathAllowsPopup(s.pathname)) return false;
  if (s.snoozedAt != null && s.now - s.snoozedAt < WELCOME_POPUP_SNOOZE_DAYS * 86_400_000) return false;
  return true;
}

/** Milliseconds until the timer should fire, given when the session began. */
export function msUntilTimed(sessionStart: number, now: number): number {
  return Math.max(0, sessionStart + WELCOME_POPUP_DELAY_S * 1000 - now);
}

/** A cursor leaving through the TOP of the window — heading for the tab bar or
 *  the address bar. Leaving through a side is usually just a wide mouse move. */
export function isExitIntent(e: { clientY: number; relatedTarget: unknown }): boolean {
  return e.relatedTarget == null && e.clientY <= 0;
}
