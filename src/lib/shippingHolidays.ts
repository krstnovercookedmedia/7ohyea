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

/**
 * How far ahead the timer warns about a closed day. A week covers the case
 * that matters — the Friday before a long weekend — without a notice sitting
 * on the site for most of a month before Christmas.
 */
export const HOLIDAY_NOTICE_DAYS = 7;

export interface UpcomingHoliday {
  /** ISO `YYYY-MM-DD`. */
  iso: string;
  name: string;
  /** 0 = today, 1 = tomorrow … */
  daysAway: number;
  /** 0 = Sunday … 6 = Saturday. */
  dow: number;
  mo: number;
  d: number;
}

/**
 * Closed WEEKDAYS from today through the next `days - 1` days, soonest first.
 *
 * Client, 2026-09-30: *"add a notification or a banner in the timer where you
 * could show that there's an upcoming holiday"*. The countdown already skipped
 * holidays when working out the dispatch day, but it only ever said so AFTER
 * the fact — on the Friday before Thanksgiving it announced "ships Tuesday" the
 * moment the cutoff passed, and until then nothing warned that Monday was shut.
 *
 * ⚠️ **Weekend holidays are left out on purpose.** Boxing Day 2026 is a
 * Saturday: nothing ships then anyway, so naming it tells a customer about a
 * closure that changes nothing. The observed Monday is the one that matters,
 * and that is its own entry in `NO_SHIP_DATES`.
 *
 * Takes the calendar date (in the store's timezone — the caller converts)
 * rather than an instant, so this file stays free of timezone logic and
 * import-free.
 */
export function upcomingHolidays(y: number, mo: number, d: number, days = HOLIDAY_NOTICE_DAYS): UpcomingHoliday[] {
  const out: UpcomingHoliday[] = [];
  const base = Date.UTC(y, mo - 1, d);
  for (let i = 0; i < days; i++) {
    const t = new Date(base + i * 86_400_000);
    const yy = t.getUTCFullYear(), mm = t.getUTCMonth() + 1, dd = t.getUTCDate();
    const dow = t.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const name = holidayOn(yy, mm, dd);
    if (name) out.push({ iso: isoDate(yy, mm, dd), name, daysAway: i, dow, mo: mm, d: dd });
  }
  return out;
}

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The sentence the timer shows, or null when no closed weekday is coming up.
 *
 * "Closed today for Truth and Reconciliation Day — no parcels ship."
 * "Closed Mon, Oct 12 for Thanksgiving — no parcels ship that day."
 * "Closed Fri, Dec 25 (Christmas Day) and Mon, Dec 28 (Boxing Day (observed))…"
 *
 * Month names are spelled out here rather than via `Intl` so the server and
 * every browser produce the same string — this text renders on a clock that
 * mounts after hydration, but a locale-dependent sentence is still one a test
 * cannot pin.
 */
export function holidayNotice(list: UpcomingHoliday[]): string | null {
  if (list.length === 0) return null;
  const when = (h: UpcomingHoliday) =>
    h.daysAway === 0 ? 'today'
      : h.daysAway === 1 ? 'tomorrow'
        : `${SHORT_DAYS[h.dow]}, ${SHORT_MONTHS[h.mo - 1]} ${h.d}`;
  if (list.length === 1) {
    const h = list[0];
    return `Closed ${when(h)} for ${h.name} — no parcels ship ${h.daysAway === 0 ? 'today' : 'that day'}.`;
  }
  const parts = list.map((h) => `${when(h)} (${h.name})`);
  const joined = parts.length === 2 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `Closed ${joined} — no parcels ship on those days.`;
}
