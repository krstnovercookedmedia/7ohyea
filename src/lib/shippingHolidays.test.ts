import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NO_SHIP_DATES, isShippingDay, holidayOn, isoDate, coverageEndMs } from './shippingHolidays';
import { computeCutoff } from '../components/ShippingCountdown';

const SRC = readFileSync(path.join(process.cwd(), 'src', 'lib', 'shippingHolidays.ts'), 'utf8');

describe('shippingHolidays stays importable from the browser', () => {
  it('has no imports at all', () => {
    // ShippingCountdown is a client component, so anything reachable from here
    // ships to every visitor. Same rule and same reason as shippingRates.ts —
    // a stray `node:` import either fails the build or ships a polyfill to
    // everyone. Comments are stripped first so the prose above doesn't read as
    // the thing being banned.
    const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const imports = [...code.matchAll(/^\s*import\s.+$/gm)].map(m => m[0].trim());
    expect(imports, `shippingHolidays.ts must stay dependency-free:\n${imports.join('\n')}`).toEqual([]);
    expect(code).not.toMatch(/\brequire\s*\(/);
  });
});

// The countdown promises a dispatch day. Getting it wrong is not a crash — it is
// a customer told their parcel leaves Monday when the post office is shut, which
// nobody notices until the tracking doesn't move. Pinned to fixed instants so
// none of this depends on when the suite runs.

/** A UTC instant for a Pacific wall-clock time. PT is UTC-7 under PDT. */
function pdt(y: number, mo: number, d: number, hour: number) {
  return new Date(Date.UTC(y, mo - 1, d, hour + 7));
}
/** …and UTC-8 under PST, which December is. */
function pst(y: number, mo: number, d: number, hour: number) {
  return new Date(Date.UTC(y, mo - 1, d, hour + 8));
}

afterEach(() => vi.useRealTimers());

function at(d: Date) {
  vi.useFakeTimers();
  vi.setSystemTime(d);
  return computeCutoff();
}

describe('the holiday list itself', () => {
  it('formats dates as zero-padded ISO, matching the keys', () => {
    // A key of '2026-9-7' would silently never match anything.
    expect(isoDate(2026, 9, 7)).toBe('2026-09-07');
    for (const k of Object.keys(NO_SHIP_DATES)) expect(k).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('knows Labour Day 2026 — the one that prompted this', () => {
    expect(holidayOn(2026, 9, 7)).toBe('Labour Day');
    expect(isShippingDay(2026, 9, 7)).toBe(false);
  });

  it('still treats ordinary weekdays as shipping days', () => {
    expect(isShippingDay(2026, 9, 8)).toBe(true);   // Tue
    expect(isShippingDay(2026, 9, 10)).toBe(true);  // Thu
    expect(holidayOn(2026, 9, 8)).toBe(null);
  });

  it('still excludes weekends', () => {
    expect(isShippingDay(2026, 9, 5)).toBe(false);  // Sat
    expect(isShippingDay(2026, 9, 6)).toBe(false);  // Sun
  });

  it('carries the observed day when a holiday lands on a weekend', () => {
    // Boxing Day 2026 is a Saturday, so the day actually taken off is Monday
    // the 28th. Listing only the Saturday would change nothing, since Saturday
    // was already excluded — the Monday entry is the one that does work.
    expect(holidayOn(2026, 12, 26)).toBeTruthy();
    expect(isShippingDay(2026, 12, 28)).toBe(false);
    expect(holidayOn(2026, 12, 28)).toMatch(/observed/i);
  });

  it('does not list holidays already past, which would break unrelated tests', () => {
    // BC Day 2026 (3 Aug) is deliberately absent: it cannot affect a future
    // dispatch, and shipCutoff.test.ts uses that week as an ordinary one.
    expect(holidayOn(2026, 8, 3)).toBe(null);
  });

  it('🔴 covers at least 120 days ahead, or the list has gone stale', () => {
    // A hand-maintained list fails SILENTLY when it runs out: holidays simply
    // stop being skipped. This is a deliberate alarm with four months of
    // warning. If it fails, ADD THE NEXT YEAR to NO_SHIP_DATES — do not raise
    // the threshold or delete the test.
    const daysCovered = (coverageEndMs() - Date.now()) / 86_400_000;
    expect(
      daysCovered,
      'NO_SHIP_DATES is running out — add the next year of BC statutory holidays',
    ).toBeGreaterThan(120);
  });
});

describe('computeCutoff across a holiday', () => {
  it('🔴 does not promise dispatch on Labour Day', () => {
    // The exact scenario: Friday 4 Sep 2026 after the cutoff. Before this, the
    // weekend rule rolled to Monday — which is Labour Day and ships nothing,
    // while the old Wix site carried a banner saying exactly that.
    const r = at(pdt(2026, 9, 4, 16));
    expect(r.shipsToday).toBe(false);
    expect(r.shipDow).toBe(2);          // Tuesday, not Monday
    expect(r.daysAhead).toBe(4);        // Sat, Sun, Mon skipped
  });

  it('names the holiday so the copy can explain the delay', () => {
    // "We don't ship weekends" is true here and is not the reason dispatch is
    // Tuesday. The customer is owed the actual answer.
    expect(at(pdt(2026, 9, 4, 16)).holidayName).toBe('Labour Day');
  });

  it('reports no holiday when a plain weekend is the only reason', () => {
    // Friday 11 Sep 2026 after cutoff -> Monday 14th, nothing closed.
    const r = at(pdt(2026, 9, 11, 16));
    expect(r.shipDow).toBe(1);
    expect(r.holidayName).toBe(null);
  });

  it('does not promise dispatch ON the holiday itself', () => {
    // Someone browsing on Labour Day morning must not be told "ships today".
    const r = at(pdt(2026, 9, 7, 9));
    expect(r.shipsToday).toBe(false);
    expect(r.shipDow).toBe(2);
    expect(r.holidayName).toBe('Labour Day');
  });

  it('still ships today on an ordinary weekday before the cutoff', () => {
    const r = at(pdt(2026, 9, 8, 9));
    expect(r.shipsToday).toBe(true);
    expect(r.holidayName).toBe(null);
  });

  it('handles a holiday cluster longer than a weekend', () => {
    // Christmas 2026: Fri 25th closed, Sat/Sun, Mon 28th closed (Boxing Day
    // observed) -> Tuesday the 29th. This is why the search runs 9 days rather
    // than 7: from Thursday evening, a 7-day window can miss the far side of a
    // cluster and fall through to the "ships today" fallback, which would
    // promise same-day dispatch on a closed day.
    const r = at(pst(2026, 12, 24, 16));
    expect(r.shipsToday).toBe(false);
    expect(r.shipDow).toBe(2);          // Tuesday 29th
    expect(r.holidayName).toBeTruthy();
  });

  it('never returns a target on a non-shipping day', () => {
    // The property that actually matters, swept across a run of dates rather
    // than asserted case by case: whatever the answer, it must be a day a
    // parcel can be handed over.
    for (let d = 1; d <= 31; d++) {
      for (const hour of [9, 16]) {
        const r = at(pdt(2026, 12, Math.min(d, 31), hour));
        const t = new Date(r.target);
        // Read the target back as a Pacific calendar date.
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(t).split('-').map(Number);
        expect(
          isShippingDay(parts[0], parts[1], parts[2]),
          `Dec ${d} @${hour}h targeted ${parts.join('-')}, which is not a shipping day`,
        ).toBe(true);
      }
    }
  });
});
