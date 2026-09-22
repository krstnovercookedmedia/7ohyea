import { SITE } from '@/config/site';

// What day it is FOR THE STORE, which is a business in British Columbia.
//
// 🔴 **"Orders today" was a UTC day, so it rolled over at 5pm Pacific.** The
// admin Overview did `new Date(); setUTCHours(0, 0, 0, 0)`, so from five in the
// afternoon the owner's dashboard reported the next day's figures — an evening
// with thirty orders behind it read "Orders today: 2", and the day's revenue
// reset while the shop was still taking orders. The Reports chart had the same
// boundary, so a late-afternoon order was charted on the following day.
//
// 🔑 **Pacific, not the viewer's clock.** A revenue day belongs to the business,
// not to whoever happens to be looking: the team spans time zones, and two
// people reading the same dashboard must see the same number for "today". It is
// the same zone the shipping cutoff already uses (`SITE.shipping.timeZone`) and
// for the same reason — the parcels are handed over in Nanaimo.
//
// ⚠️ Deliberately NOT applied to customer-facing pages. Someone reading their
// own order history should see their own local date, which is what a bare
// `toLocaleDateString('en-CA')` in a client component already gives them.

/** The store's IANA zone. One source, shared with the dispatch countdown. */
export const STORE_TZ = SITE.shipping.timeZone;

/**
 * The store-local calendar parts of an instant.
 *
 * `Intl` rather than date arithmetic, because the offset is not a constant —
 * it moves with daylight saving, and a hardcoded −8 is wrong for eight months
 * of the year.
 */
function parts(d: Date): { y: number; m: number; d: number } {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: STORE_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d);
  const g = (t: string) => Number(f.find(x => x.type === t)?.value || 0);
  return { y: g('year'), m: g('month'), d: g('day') };
}

/**
 * `YYYY-MM-DD` for the store's day containing this instant.
 *
 * This is the bucket key for anything counted per day. An order placed at
 * 18:00 Pacific on the 17th belongs to the 17th, where the UTC key put it on
 * the 18th.
 */
export function storeDayKey(d: Date = new Date()): string {
  const p = parts(d);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/**
 * The instant the store's current day began, as a real UTC `Date` — which is
 * what a `created_at >= …` filter needs.
 *
 * 🔑 It finds the offset by measuring rather than assuming: take midnight
 * *named* in store-local terms, read what zone offset actually applied at that
 * moment, and correct by it. That is what makes it right on the two days a year
 * the clocks move, where adding a fixed number of hours is an hour out.
 */
export function startOfStoreDay(now: Date = new Date()): Date {
  const p = parts(now);
  // A first guess that treats the local wall-clock date as if it were UTC…
  const guess = Date.UTC(p.y, p.m - 1, p.d, 0, 0, 0);
  // …then read the real offset in force at that instant and subtract it.
  return new Date(guess + offsetMs(new Date(guess)));
}

/** How far the store's clock sits from UTC at a given instant, in ms. */
function offsetMs(at: Date): number {
  // `en-CA` + `timeZoneName: 'longOffset'` yields e.g. "GMT-07:00".
  const name = new Intl.DateTimeFormat('en-CA', { timeZone: STORE_TZ, timeZoneName: 'longOffset' })
    .formatToParts(at).find(x => x.type === 'timeZoneName')?.value || '';
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!m) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  return -sign * (Number(m[2]) * 3600_000 + Number(m[3]) * 60_000);
}

/** N store-days back from today, as the instant that day began. */
export function storeDaysAgo(n: number, now: Date = new Date()): Date {
  return new Date(startOfStoreDay(now).getTime() - n * 86_400_000);
}

/**
 * The store-local time of day, for the admin's order list.
 *
 * Kristine, 2026-09-22: *"can we add in admin a time stamp when the order is
 * made"*. The Orders table showed `Sep 22` and nothing finer, so two orders
 * twenty minutes apart were indistinguishable and "did this come in before or
 * after I marked the last one paid?" had no answer on the screen.
 *
 * 🔴 **STORE-local, never the viewer's clock, and that is the whole reason this
 * lives here rather than being a `toLocaleTimeString()` at the call site.** The
 * Overview's "Orders today" counts a **Vancouver** day (see the top of this
 * file). A bare browser format would render an order placed at 11pm Pacific as
 * the next day for anyone reading it further east — so the row and the counter
 * above it would disagree about which day an order belongs to, which is the
 * exact bug `storeDayKey` exists to prevent, reintroduced one column over.
 *
 * ⚠️ **It carries the zone, and that is not decoration.** A bare "11:47 p.m."
 * is only unambiguous to someone who already knows which clock it is on, and
 * the whole point is that it is *not* theirs. `timeZoneName: 'short'` renders
 * `PDT` / `PST`, which also moves correctly across the two days a year the
 * clocks change rather than freezing a label that is wrong for eight months.
 *
 * ⚠️ `en-CA` explicitly, per the sweep in `storeTime.test.ts` — without a
 * locale the browser picks between `11:47 p.m.` and `23:47` by its own
 * settings, so two people reading one dashboard see different formats.
 */
export function storeTimeOfDay(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-CA', {
    timeZone: STORE_TZ, hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
}
