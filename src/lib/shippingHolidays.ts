// Days the store cannot hand a parcel to a carrier, beyond weekends.
//
// The ship-cutoff countdown already knows the post office is shut on Saturday
// and Sunday. It did not know about statutory holidays, so on the Friday before
// Labour Day it told customers "ships Monday" for a day when nothing ships —
// while the old Wix site was carrying a banner saying the opposite. Found
// 2026-09-04, two days before that exact weekend.
//
// ⚠️ **Must stay import-free.** `ShippingCountdown` is a client component, so
// anything reachable from here ships to every visitor. Same rule and same reason
// as `shippingRates.ts` — see CLAUDE.md, "Shipping copy vs. shipping code".
//
// 🔴 **This is a hand-maintained list and it WILL run out.** Good Friday moves
// with Easter and several others are "nth Monday of", so computing them is more
// code than it is worth for a list a person can read and check. The cost is that
// an expired list fails **silently** — holidays simply stop being skipped and
// nobody notices. `shippingHolidays.test.ts` therefore fails the build once
// coverage drops under 120 days, which is a deliberate alarm with four months of
// warning, not a bug.
//
// Scope: **British Columbia**, because that is where parcels are handed over
// (`SHIP_FROM_*` is Nanaimo). BC statutory days that Canada Post observes —
// so BC Family Day and BC Day are here, and provincial days that BC does not
// keep are not.

/** ISO `YYYY-MM-DD` → the holiday's name, as a customer would recognise it. */
export const NO_SHIP_DATES: Readonly<Record<string, string>> = {
  // ── 2026 ────────────────────────────────────────────────────────────────
  '2026-09-07': 'Labour Day',
  '2026-09-30': 'Truth and Reconciliation Day',
  '2026-10-12': 'Thanksgiving',
  '2026-11-11': 'Remembrance Day',
  '2026-12-25': 'Christmas Day',
  '2026-12-26': 'Boxing Day',
  // Boxing Day 2026 falls on a Saturday, so the day actually taken off is the
  // following Monday. The Saturday entry above is harmless (already a weekend);
  // this is the one that changes what the countdown says.
  '2026-12-28': 'Boxing Day (observed)',

  // ── 2027 ────────────────────────────────────────────────────────────────
  '2027-01-01': "New Year's Day",
  '2027-02-15': 'Family Day',
  '2027-03-26': 'Good Friday',
  '2027-05-24': 'Victoria Day',
  '2027-07-01': 'Canada Day',
  '2027-08-02': 'BC Day',
  '2027-09-06': 'Labour Day',
  '2027-09-30': 'Truth and Reconciliation Day',
  '2027-10-11': 'Thanksgiving',
  '2027-11-11': 'Remembrance Day',
  // Christmas 2027 is a Saturday and Boxing Day a Sunday, so both observed days
  // land on the following Monday and Tuesday.
  '2027-12-25': 'Christmas Day',
  '2027-12-27': 'Christmas Day (observed)',
  '2027-12-28': 'Boxing Day (observed)',
};

/** `YYYY-MM-DD` for a calendar date, zero-padded. */
export function isoDate(y: number, mo: number, d: number): string {
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** The holiday falling on this date, or null. */
export function holidayOn(y: number, mo: number, d: number): string | null {
  return NO_SHIP_DATES[isoDate(y, mo, d)] ?? null;
}

/**
 * Can a parcel actually be handed over on this date?
 *
 * Takes the calendar date rather than just the weekday, because that is the
 * whole point — a holiday is a *date*, and the previous `isBusinessDay(dow)`
 * could not express one.
 */
export function isShippingDay(y: number, mo: number, d: number): boolean {
  // A date's weekday is fixed regardless of timezone, so a UTC read is correct.
  const dow = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  if (dow === 0 || dow === 6) return false;
  return !holidayOn(y, mo, d);
}

/** The furthest date this list covers, as ms. Used by the staleness guard. */
export function coverageEndMs(): number {
  const keys = Object.keys(NO_SHIP_DATES).sort();
  const last = keys[keys.length - 1];
  if (!last) return 0;
  const [y, mo, d] = last.split('-').map(Number);
  return Date.UTC(y, mo - 1, d);
}
