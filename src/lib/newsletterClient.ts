import { signups, type SignupPlacement } from './track';

/**
 * The ONE browser-side path onto the newsletter list.
 *
 * Every form that subscribes — the home/shop panel, the compact forms on the
 * product page, cart, blog and footer, the post-order invite and the popup —
 * goes through `subscribeToNewsletter`. Before this the panel had its own
 * fetch, and it showed "You're subscribed" whatever came back: it never read
 * the response, so a 500 from `/api/subscribe` (which since 2026-09-12 answers
 * 500 precisely when the row did NOT store) still printed the tick. A customer
 * who saw that tick and never heard from us had been told something false.
 *
 * 🔴 `res.ok` is checked, and a failure returns the server's own message. The
 * route already words its errors for a customer ("We couldn't save that just
 * now…"); replacing them with a generic one throws that away.
 *
 * `SUBSCRIBED_KEY` remembers on THIS device that the visitor is on the list, so
 * the popup does not ask somebody who signed up a minute ago. ⚠️ It is a
 * courtesy, never a fact the server relies on: it lives in one browser, is
 * cleared with site data, and a person on two devices will be asked once on
 * the second.
 */

export const SUBSCRIBED_KEY = '7oh_subscribed';

export type SubscribeResult = { ok: true } | { ok: false; error: string };

const VALID = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function looksLikeEmail(v: string): boolean {
  return VALID.test(v.trim());
}

export function markSubscribed(): void {
  try { localStorage.setItem(SUBSCRIBED_KEY, '1'); } catch { /* storage blocked */ }
}

/** True only when THIS browser has seen a successful signup. Never throws. */
export function isMarkedSubscribed(): boolean {
  try { return localStorage.getItem(SUBSCRIBED_KEY) === '1'; } catch { return false; }
}

export async function subscribeToNewsletter(
  email: string,
  placement: SignupPlacement,
): Promise<SubscribeResult> {
  const clean = email.trim();
  if (!looksLikeEmail(clean)) return { ok: false, error: 'Please enter a valid email address.' };
  try {
    const res = await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clean }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({} as { error?: string }));
      return { ok: false, error: d.error || "We couldn't save that just now. Please try again in a moment." };
    }
    markSubscribed();
    // After the server said yes, never before — counting attempts as signups
    // would make the GA4 key event report people who are not on the list.
    signups.newsletter(placement);
    return { ok: true };
  } catch {
    return { ok: false, error: "Couldn't reach us. Please check your connection and try again." };
  }
}
