import { describe, it, expect, vi, afterEach } from 'vitest';
import { computeCutoff } from '../components/ShippingCountdown';
import { SITE } from '../config/site';

// The ship-cutoff countdown is date arithmetic across a timezone with a weekend
// rule, which is easy to get subtly wrong and hard to notice — it just quietly
// promises a dispatch day the warehouse can't meet. Pinned to fixed instants so
// these never depend on when the suite runs.

const { cutoffHour, cutoffMinute, timeZone } = SITE.shipping;

/** A UTC instant for the given Pacific wall-clock time. PT is UTC-7 in August. */
function pacific(day: number, hour: number, minute = 0) {
  return new Date(Date.UTC(2026, 7, day, hour + 7, minute)); // Aug 2026, PDT
}

afterEach(() => vi.useRealTimers());

function at(d: Date) {
  vi.useFakeTimers();
  vi.setSystemTime(d);
  return computeCutoff();
}

describe('computeCutoff', () => {
  it('is configured for a weekday afternoon cutoff in Pacific time', () => {
    expect(timeZone).toMatch(/Los_Angeles|Vancouver|Pacific/);
    expect(cutoffHour).toBeGreaterThanOrEqual(12);
  });

  it('ships today when a weekday order beats the cutoff', () => {
    // Monday 3 Aug 2026, well before a 14:00 cutoff.
    const r = at(pacific(3, 9));
    expect(r.shipsToday).toBe(true);
    expect(r.daysAhead).toBe(0);
  });

  it('rolls to the next weekday once the cutoff passes', () => {
    // Monday after the cutoff -> Tuesday.
    const r = at(pacific(3, cutoffHour + 1));
    expect(r.shipsToday).toBe(false);
    expect(r.shipDow).toBe(2); // Tuesday
  });

  it('skips the weekend after Friday cutoff', () => {
    // Friday 7 Aug after cutoff -> Monday, not Saturday.
    const r = at(pacific(7, cutoffHour + 1));
    expect(r.shipsToday).toBe(false);
    expect(r.shipDow).toBe(1); // Monday
    expect(r.daysAhead).toBe(3);
  });

  it('still ships Friday when the order beats Friday cutoff', () => {
    const r = at(pacific(7, 8));
    expect(r.shipsToday).toBe(true);
  });

  it('targets Monday all through the weekend', () => {
    for (const [day, label] of [[8, 'Saturday'], [9, 'Sunday']] as const) {
      const r = at(pacific(day, 10));
      expect(r.shipsToday, label).toBe(false);
      expect(r.shipDow, label).toBe(1); // Monday
    }
  });

  it('never targets a Saturday or Sunday dispatch', () => {
    // Sweep a full week at several hours; the warehouse is closed at weekends,
    // so no input may ever produce a weekend ship day.
    for (let day = 3; day <= 9; day++) {
      for (const hour of [0, 8, cutoffHour, cutoffHour + 1, 23]) {
        const r = at(pacific(day, hour));
        expect([1, 2, 3, 4, 5], `day ${day} hour ${hour}`).toContain(r.shipDow);
      }
    }
  });

  it('always returns a target in the future', () => {
    for (let day = 3; day <= 9; day++) {
      const now = pacific(day, 11);
      const r = at(now);
      expect(r.target, `day ${day}`).toBeGreaterThan(now.getTime());
    }
  });
});
