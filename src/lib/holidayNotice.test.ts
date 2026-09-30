import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { upcomingHolidays, holidayNotice, HOLIDAY_NOTICE_DAYS } from './shippingHolidays';

const COMPONENT = readFileSync(path.join(process.cwd(), 'src', 'components', 'ShippingCountdown.tsx'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
const CSS = readFileSync(path.join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8');

describe('upcomingHolidays', () => {
  it('finds a holiday a few days out, with its distance', () => {
    // Fri 2026-10-09 → Thanksgiving Mon 2026-10-12
    const list = upcomingHolidays(2026, 10, 9);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ iso: '2026-10-12', name: 'Thanksgiving', daysAway: 3, dow: 1 });
  });

  it('includes today', () => {
    expect(upcomingHolidays(2026, 9, 30)[0]).toMatchObject({ iso: '2026-09-30', daysAway: 0 });
  });

  it('stops at the window', () => {
    // Thanksgiving is 7 days after 2026-10-05; a 7-day window is days 0–6.
    expect(upcomingHolidays(2026, 10, 5)).toEqual([]);
    expect(upcomingHolidays(2026, 10, 6)).toHaveLength(1);
    expect(HOLIDAY_NOTICE_DAYS).toBe(7);
  });

  it('skips a holiday that falls on a weekend, and keeps the observed weekday', () => {
    // Boxing Day 2026 is a Saturday; the observed day is Monday the 28th.
    const isos = upcomingHolidays(2026, 12, 22).map(h => h.iso);
    expect(isos).toEqual(['2026-12-25', '2026-12-28']);
  });

  it('crosses a year boundary', () => {
    const isos = upcomingHolidays(2026, 12, 29).map(h => h.iso);
    expect(isos).toEqual(['2027-01-01']);
  });
});

describe('holidayNotice', () => {
  it('says nothing when nothing is closed', () => {
    expect(holidayNotice([])).toBeNull();
  });

  it('names the day and the holiday', () => {
    expect(holidayNotice(upcomingHolidays(2026, 10, 9)))
      .toBe('Closed Mon, Oct 12 for Thanksgiving — no parcels ship that day.');
  });

  it('says today and tomorrow in words', () => {
    expect(holidayNotice(upcomingHolidays(2026, 9, 30))).toMatch(/^Closed today for Truth and Reconciliation Day — no parcels ship today\.$/);
    expect(holidayNotice(upcomingHolidays(2026, 9, 29))).toMatch(/^Closed tomorrow for /);
  });

  it('lists several closures in one sentence', () => {
    expect(holidayNotice(upcomingHolidays(2026, 12, 22)))
      .toBe('Closed Fri, Dec 25 (Christmas Day) and Mon, Dec 28 (Boxing Day (observed)) — no parcels ship on those days.');
  });
});

describe('the timer renders it', () => {
  it('computes it on the STORE calendar, not the visitor\'s', () => {
    expect(COMPONENT).toMatch(/partsInTz\(Date\.now\(\), SITE\.shipping\.timeZone\)/);
    expect(COMPONENT).toMatch(/holidayNotice\(upcomingHolidays\(/);
  });

  it('shows it on all three variants, outside the measured strip', () => {
    // Hero, and the shared compact/inline return.
    expect(COMPONENT.match(/className=\{?[`'"]ship-holiday/g)?.length).toBeGreaterThanOrEqual(2);
    expect(COMPONENT).toMatch(/<span className="ship-inline">\{line\}<\/span>\{note\}/);
    expect(COMPONENT).toMatch(/<div className="ship-compact">\{line\}<\/div>\{note\}/);
  });

  it('is amber on paper, and takes its own row in the /shop results row', () => {
    const rule = CSS.slice(CSS.indexOf('.ship-holiday {'), CSS.indexOf('.ship-holiday-inline'));
    expect(rule).toMatch(/background: var\(--warn-bg\)/);
    expect(rule).not.toMatch(/--forest/);
    expect(CSS).toMatch(/\.ship-holiday-inline\s*\{\s*flex: 1 0 100%;/);
  });
});
