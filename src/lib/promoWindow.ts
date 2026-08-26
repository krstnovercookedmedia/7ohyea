// A promo code's live window, and the local-time conversions the form needs.
//
// Two problems this replaces.
//
// **The dates were wrong by a timezone.** The expiry field was a bare
// `<input type="date">` whose `YYYY-MM-DD` value went straight into a
// `timestamptz`, which Postgres reads as midnight UTC. A code set to expire on
// 31 August therefore stopped working at 5pm on the 30th in Vancouver — the
// operator's own timezone, and the store's. Nothing showed a time, so there was
// nothing to notice.
//
// **The status rule was duplicated.** The admin list recomputed "expired" inline
// while `validateDiscount` decided the real answer server-side, so the badge and
// the checkout could disagree — and once a start date exists there are four
// states to get wrong, not two.

export interface PromoWindow {
  active?: boolean | null;
  starts_at?: string | null;
  expires_at?: string | null;
  max_uses?: number | null;
  uses_count?: number | null;
}

export type PromoState = 'disabled' | 'scheduled' | 'expired' | 'used-up' | 'active';

/**
 * What a code is doing right now.
 *
 * Order matters and matches `validateDiscount`, so the badge never contradicts
 * what a customer is told:
 *
 *  - `disabled` first, because switching a code off is meant to stop it whatever
 *    its dates say.
 *  - `scheduled` before `expired`: a window can be entirely in the past AND the
 *    future only if it is misconfigured, and "hasn't started" is the more useful
 *    thing to show for a code being set up.
 *  - `used-up` before `active`, since a code at its cap is not usable even
 *    though its window is open.
 */
export function promoState(c: PromoWindow, now: Date = new Date()): PromoState {
  if (c.active === false) return 'disabled';
  if (c.starts_at && new Date(c.starts_at) > now) return 'scheduled';
  if (c.expires_at && new Date(c.expires_at) < now) return 'expired';
  if (c.max_uses != null && (c.uses_count ?? 0) >= c.max_uses) return 'used-up';
  return 'active';
}

export const PROMO_STATE_LABEL: Record<PromoState, string> = {
  disabled: 'Disabled',
  scheduled: 'Scheduled',
  expired: 'Expired',
  'used-up': 'Used up',
  active: 'Active',
};

/**
 * An ISO timestamp as a `datetime-local` input value, in the viewer's timezone.
 *
 * Built from the local getters rather than by slicing the ISO string: slicing
 * gives UTC, which is the bug above in the other direction — a code stored as
 * 2026-09-01T07:00:00Z would show as "Sep 1, 07:00" to an operator for whom it
 * fires at midnight on the 1st.
 */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * A `datetime-local` value back to an ISO timestamp, read as local time.
 *
 * `new Date('2026-09-01T00:00')` — no zone suffix — is parsed as local by every
 * current engine, which is what makes the round trip honest: the operator types
 * the moment they mean and that is the moment stored.
 */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Why this window can't be saved, or null if it's fine.
 *
 * A window that ends before it starts is silently dead — `validateDiscount`
 * would reject it as expired for its whole life, and the admin list would show
 * "Scheduled" forever. Cheap to catch at the point of typing.
 */
export function promoWindowError(startsAt: string | null, expiresAt: string | null): string | null {
  if (!startsAt || !expiresAt) return null;
  const s = new Date(startsAt);
  const e = new Date(expiresAt);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  if (e <= s) return 'The end date must be after the start date.';
  return null;
}
