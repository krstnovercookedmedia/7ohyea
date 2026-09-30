'use client';

import { useEffect, useState } from 'react';
import { SITE } from '@/config/site';
import { RED_ON_DARK, RED_RGB } from '@/config/brand';
import { isShippingDay, holidayOn, upcomingHolidays, holidayNotice } from '@/lib/shippingHolidays';
import PaymentMarks from './PaymentMarks';

// Wall-clock time in a timezone → absolute UTC ms (DST-safe).
function zonedWallToUtcMs(y: number, mo: number, d: number, h: number, mi: number, tz: string) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, 0);
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p: Record<string, string> = {};
  dtf.formatToParts(new Date(guess)).forEach(x => { if (x.type !== 'literal') p[x.type] = x.value; });
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return guess - (asUtc - guess);
}

function partsInTz(ms: number, tz: string) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const p: Record<string, string> = {};
  dtf.formatToParts(new Date(ms)).forEach(x => { if (x.type !== 'literal') p[x.type] = x.value; });
  return { y: +p.year, mo: +p.month, d: +p.day };
}

// Day-of-week (0 = Sun … 6 = Sat) for a calendar date — a date's weekday is
// fixed regardless of timezone, so a UTC read of the same y/mo/d is correct.
function dowOf(y: number, mo: number, d: number) {
  return new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
}

// Next shipping dispatch: the cutoff instant of the next day we can actually
// hand a parcel over. Weekends are out (post office shut Sat/Sun) and so are
// statutory holidays — see shippingHolidays.ts, which is why this takes the
// whole date rather than just the weekday.
//
// 🔴 `holidayName` is the holiday that caused the roll-forward, when one did.
// It exists so the copy can say *why* dispatch is Tuesday instead of repeating
// "we don't ship weekends", which on the Friday before Labour Day is both
// unhelpful and not the actual reason.
//
// Exported for tests: the weekend/holiday/cutoff rollover is fiddly date logic
// and the easiest thing in this file to get subtly wrong.
export function computeCutoff() {
  const { cutoffHour, cutoffMinute, timeZone } = SITE.shipping;
  const now = Date.now();
  const t = partsInTz(now, timeZone);
  const todayCutoff = zonedWallToUtcMs(t.y, t.mo, t.d, cutoffHour, cutoffMinute, timeZone);

  // Ships today only on a shipping day, before the cutoff.
  if (isShippingDay(t.y, t.mo, t.d) && now < todayCutoff) {
    return { target: todayCutoff, shipsToday: true, daysAhead: 0, shipDow: dowOf(t.y, t.mo, t.d), holidayName: null as string | null };
  }

  // Otherwise advance to the next shipping day and target its cutoff. Anchor on
  // noon so adding whole days can't land on a DST-shifted instant.
  const noonToday = zonedWallToUtcMs(t.y, t.mo, t.d, 12, 0, timeZone);
  // Remember the first holiday stepped over, so the copy can name it. A weekend
  // needs no explaining; a closed Monday does.
  //
  // 🔴 Seeded with TODAY's holiday, not just the days ahead. Someone browsing on
  // Labour Day itself is delayed by a holiday the loop below never looks at — it
  // starts at tomorrow, finds an ordinary Tuesday, and returns immediately. The
  // reason line then fell back to "we don't ship weekends" on a Monday, which is
  // both wrong and the least useful thing it could say. Caught by a test rather
  // than by reading it.
  let skipped: string | null = holidayOn(t.y, t.mo, t.d);
  // 9 days, not 7: a holiday adjacent to a weekend can push dispatch further
  // out than a week from a Saturday, and returning "today" as a fallback would
  // promise same-day dispatch on a closed day.
  for (let i = 1; i <= 9; i++) {
    const p = partsInTz(noonToday + i * 86_400_000, timeZone);
    if (isShippingDay(p.y, p.mo, p.d)) {
      return { target: zonedWallToUtcMs(p.y, p.mo, p.d, cutoffHour, cutoffMinute, timeZone), shipsToday: false, daysAhead: i, shipDow: dowOf(p.y, p.mo, p.d), holidayName: skipped };
    }
    skipped ??= holidayOn(p.y, p.mo, p.d);
  }
  return { target: todayCutoff, shipsToday: true, daysAhead: 0, shipDow: dowOf(t.y, t.mo, t.d), holidayName: null as string | null };
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * The time remaining, written with UNITS rather than colons — `9h 43m 38s`.
 *
 * 🔴 Client, 2026-09-09: 'can we add the word "Hours" they might mistaken it
 * with time'. `09:43:38` is exactly the shape of a clock time, so a customer
 * reads the countdown as "order by 9:43" — a deadline they then miss by nine
 * hours, or panic about nine hours early. The units remove the ambiguity
 * outright rather than labelling it.
 *
 * Takes the already-padded strings the ticker builds, so there is one place that
 * decides the padding.
 *
 * Exported for tests: it is small, it has two branches, and both of them are
 * only visible for a few minutes a day on a live clock.
 */
export function formatCountdown(h: string, m: string, s: string): string {
  // The hours slot drops its leading zero, and disappears entirely under an
  // hour. `0h 43m 12s` reads as broken, and a unit labelling a zero has thrown
  // away the thing the unit was for.
  const hrs = Number(h);
  // Minutes and seconds stay PADDED. `9h 3m 8s` reads as a glitch beside a
  // ticking clock, and `tnum` (tabular-nums, on the element) already keeps the
  // width stable, so the padding costs no jitter.
  return hrs > 0 ? `${hrs}h ${m}m ${s}s` : `${m}m ${s}s`;
}

function Unit({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <span className="display tnum" style={{ fontSize: 'clamp(2.7rem, 8vw, 3.9rem)', fontWeight: 800, color: '#fff', lineHeight: 1 }}>{value}</span>
      <span className="mono" style={{ fontSize: 12, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--platinum-2)', marginTop: 7 }}>{label}</span>
    </div>
  );
}

/**
 * `hero` is the full panel at the top of the home page. `compact` is a single
 * boxed line for the top of a product page — client, 2026-09-09: "a smaller
 * version of the timer up top as well, since no one is probably going to go back
 * to the landing page". `inline` is the same sentence with no box at all, for
 * the /shop results row — client, same day: "can you also add the shipping time
 * in the Shop?".
 *
 * 🔑 ONE component, one clock. The cutoff is weekend- and holiday-aware and
 * gets the roll-forward subtly wrong if reimplemented (see computeCutoff's
 * notes, and the 9-day search window that exists because of Christmas). A
 * second copy for the product page would be a second thing to keep in step with
 * shippingHolidays.ts, and the failure would be quiet: two pages promising
 * different dispatch days.
 *
 * ⚠️ The variants are on OPPOSITE GROUNDS. The hero panel sits on the dark
 * banner and is drawn in white; the product and shop pages are paper, so those
 * two use --forest-tint / --forest-line and ink text. A colour that works on one
 * is invisible on the other — don't share the palette between them.
 */
export default function ShippingCountdown({ variant = 'hero' }: { variant?: 'hero' | 'compact' | 'inline' } = {}) {
  const [state, setState] = useState<{ h: string; m: string; s: string; shipsToday: boolean; shipLabel: string; localTime: string; holidayName: string | null; holidayNote: string | null } | null>(null);

  useEffect(() => {
    const tick = () => {
      const { target, shipsToday, daysAhead, shipDow, holidayName } = computeCutoff();
      const rem = Math.max(0, target - Date.now());
      const total = Math.floor(rem / 1000);
      const pad = (n: number) => String(n).padStart(2, '0');
      // The cutoff instant expressed in THIS visitor's own local time.
      const localTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(target));
      // When it dispatches: "today", "tomorrow", or the named weekday (so a
      // Friday-night / weekend visitor sees "Monday", never Saturday).
      const shipLabel = shipsToday ? 'today' : daysAhead === 1 ? 'tomorrow' : DAY_NAMES[shipDow];
      // Closed weekdays coming up, judged on the STORE's calendar (Nanaimo), not
      // the visitor's — a closure is a fact about the post office there.
      const today = partsInTz(Date.now(), SITE.shipping.timeZone);
      const holidayNote = holidayNotice(upcomingHolidays(today.y, today.mo, today.d));
      setState({
        h: pad(Math.floor(total / 3600)),
        m: pad(Math.floor((total % 3600) / 60)),
        s: pad(total % 60),
        shipsToday,
        shipLabel,
        localTime,
        holidayName,
        holidayNote,
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // Render nothing until mounted (needs the visitor's clock; avoids hydration mismatch).
  // Same class as the real box, so the margin the mobile block tightens applies
  // here too. With the margin written inline it stayed at 26px while the box
  // dropped to 6px, and everything below jumped 20px the moment the timer
  // mounted — a layout shift on the first screen of the highest-traffic page.
  if (!state) {
    // Reserve each variant's own height. One placeholder for all three would
    // shift the product page by ~100px when the clock arrives.
    //
    // 🔴 The inline placeholder is `flex: 1 0 100%` on a phone (see the CSS), so
    // the /shop results row is already two lines tall BEFORE the clock arrives.
    // Without that it renders one line, then reflows to two the moment the
    // countdown mounts — a 25px jump on the first screen, which is the same bug
    // the hero placeholder was fixed for. On desktop the line fits beside the
    // product count, so the placeholder is zero-width there and costs nothing.
    if (variant === 'inline') return <span className="ship-inline-ph" aria-hidden />;
    return variant === 'compact'
      ? <div className="ship-compact-ph" aria-hidden />
      : <div className="ship-countdown" style={{ minHeight: 118 }} aria-hidden />;
  }

  if (variant === 'compact' || variant === 'inline') {
    // 🔑 One sentence for both, deliberately. The product page and /shop are two
    // places quoting the same cutoff, and the way that goes wrong is not a crash
    // — it is the two of them drifting into slightly different promises about
    // the same parcel. Only the chrome differs: `compact` is a bordered box,
    // `inline` is bare text that sits in a row already on the page.
    //
    // ⚠️ "order and pay within", never a bare "in": "Ships today in 3:24:11"
    // reads as the PARCEL moving in three hours. The clock counts down to the
    // ORDER cutoff, and the shorter wording turns a deadline into a delivery
    // promise. It costs width to say it properly and that is the right trade.
    //
    // 🔴 "and pay" is load-bearing, not padding (client, 2026-09-11: 'the timer
    // on the shop/product page should say "order and pay within....."'). Nothing
    // here is charged at checkout: card goes out to a Square hosted link,
    // e-Transfer and crypto are sent by hand, and an order sits `pending` until
    // the money lands. So "order within 3h" was a promise the store cannot keep
    // for a customer who places the order at 1:55pm and pays at 6pm — the
    // parcel does not move, and from their side the countdown lied. The two
    // words are the difference between a deadline on a click and a deadline on
    // a payment, and only the second one is true.
    //
    // 🔴 UNITS, not colons (client, 2026-09-09: 'can we add the word "Hours"
    // they might mistaken it with time'). `09:43:38` is exactly the shape of a
    // clock time, so a customer reads it as "order by 9:43" — a deadline they
    // then miss by nine hours, or panic about nine hours early. `9h 43m 38s`
    // cannot be read that way at all.
    //
    // ⚠️ The literal ask — `09:43:38 hours` — was MEASURED and does not fit:
    // 261px for the shortest state against 249px of text space at 320px, and
    // 304px for the widest. It wraps the strip to two lines at every phone
    // width. `9h 43m 38s` carries the same unit information in 238px and fits
    // every state from 360px up, which is why the letters are abbreviated.
    // Re-measure before lengthening this (scratchpad, and see CLAUDE.md).
    //
    const left = formatCountdown(state.h, state.m, state.s);
    const line = (
      <>
        <span className="ship-compact-dot" aria-hidden />
        <span>
          Ships <strong>{state.shipsToday ? 'today' : state.shipLabel}</strong>
          {variant === 'inline' ? ' · order and pay within ' : ' — order and pay within '}
          <strong className="tnum ship-compact-time">{left}</strong>
        </span>
      </>
    );
    // The holiday notice is a SECOND ROW INSIDE the same box (client,
    // 2026-09-30: "can you combine the two messages instead?"). As a separate
    // panel under the strip it read as two unrelated alerts stacked up, when it
    // is one fact about the same parcel: when it leaves. The main line keeps
    // its own flex row (`.ship-strip-main`) so the dot can never be stranded
    // on a line of its own once the box turns into a column.
    // The box only grows in the week before a closed weekday — the strip's
    // reserved height is still the floor, so an ordinary week is unchanged.
    const note = state.holidayNote && (
      <span className="ship-holiday-row" role="note">
        <span aria-hidden>📅</span>
        <span>{state.holidayNote}</span>
      </span>
    );
    const body = note ? <><span className="ship-strip-main">{line}</span>{note}</> : line;
    const cls = note ? ' has-holiday' : '';
    return variant === 'inline'
      ? <span className={`ship-inline${cls}`}>{body}</span>
      : <div className={`ship-compact${cls}`}>{body}</div>;
  }

  const sep = (
    <span className="display" style={{ fontSize: 'clamp(2.2rem, 6.5vw, 3.1rem)', fontWeight: 700, color: 'var(--platinum-2)', alignSelf: 'flex-start', lineHeight: 1.1 }}>:</span>
  );

  return (
    /* 🔑 `.ship-countdown` carries EVERYTHING — margin, padding, and now the
       background, border, radius and max-width too. None of it may be an inline
       style: an inline style outranks a media query, so the phone breakpoint
       could not reach it. That already mattered for the padding (the payment
       marks' height has to come out of this box's own spacing on a phone) and it
       is what blocked the mobile background image until these moved out.
       Same trap as .buy-row and .nl-copy. */
    <div className="ship-countdown">
      {/* Bigger and red (owner, 2026-09-06). This line is the reason the whole
          panel is here — the digits below only mean something once you have
          read what they are counting down to — and at 13px in platinum it read
          as a caption on the timer rather than as the message.
          15px, and `RED_ON_DARK` from the brand config rather than a literal:
          4.59:1 on this ground, which clears the 4.5:1 AA floor for normal
          text. Don't push it lighter or larger without re-checking that. */}
      {/* 🔴 LAYOUT IS IN `.ship-countdown-head`, NOT INLINE, for the same reason
          the panel's own background had to move: on a phone this row sits on a
          darkened strip so the red reads against the photograph, and an inline
          style outranks the media query that draws it. Only the two brand-red
          values stay in the JSX — they come from `brand.ts` (RED_ON_DARK, not
          `--forest`, so a future contrast fix on dark grounds stays separable
          from the light-ground one) and `brand.test.ts` is what keeps a fifth
          red from appearing. */}
      <div className="ship-countdown-head">
        <span className="ship-countdown-dot" style={{ background: RED_ON_DARK, boxShadow: `0 0 0 4px rgba(${RED_RGB},.2)` }} />
        <span className="mono ship-countdown-label" style={{ color: RED_ON_DARK }}>
          {state.shipsToday ? 'Order within: ships today' : `Next dispatch: order now, ships ${state.shipLabel}`}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <Unit value={state.h} label="hrs" />
        {sep}
        <Unit value={state.m} label="min" />
        {sep}
        <Unit value={state.s} label="sec" />
      </div>
      <div style={{ fontSize: 14, color: 'var(--sage-soft)', marginTop: 12 }}>
        {state.shipsToday ? (
          <>Order before <strong style={{ color: '#fff' }}>{SITE.shipping.cutoffLabel}</strong>
          {' '}(<strong style={{ color: '#fff' }}>{state.localTime}</strong> your time) for {SITE.shipping.promise} · ships from {SITE.region.split(',')[0]}</>
        ) : (
          <>Order before <strong style={{ color: '#fff' }}>{SITE.shipping.cutoffLabel}</strong> {state.shipLabel}
          {' '}(<strong style={{ color: '#fff' }}>{state.localTime}</strong> your time) to ship <strong style={{ color: '#fff' }}>{state.shipLabel}</strong>
          {/* 🔴 When the holiday notice is on screen it IS the reason, so the
              sentence stops here (client, 2026-09-30: "Just retain the notice
              below. Remove the 'closed Truth and Reconciliation Day · from
              British Columbia'"). Saying the closure twice, 100px apart, is
              the duplicate-sentence trap the Ship modal notes describe.
              Without a notice the old reason stays: "we don't ship weekends"
              is still the answer on an ordinary Friday night. */}
          {state.holidayNote
            ? <>.</>
            : <>{' · '}{state.holidayName ? <>closed {state.holidayName}</> : <>we don&apos;t ship weekends</>} · from {SITE.region.split(',')[0]}</>}</>
        )}
      </div>
      {/* Client, 2026-09-08: card, e-Transfer and crypto marks, in this box.
          They sit at the bottom rather than beside the timer because there is
          only ~70px spare beside the digits on a phone — enough for two marks
          at an unreadable size, or for these four across the full width. */}
      {/* Above the payment marks, so it reads as part of the dispatch
          message rather than as a footnote to the card logos. */}
      {state.holidayNote && (
        <div className="ship-holiday ship-holiday-hero" role="note">
          <span aria-hidden>📅</span> {state.holidayNote}
        </div>
      )}
      <PaymentMarks />
    </div>
  );
}
