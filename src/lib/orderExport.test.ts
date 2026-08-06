import { describe, it, expect } from 'vitest';
import { selectOrdersForExport, exportFilename, localDay, inDateRange, EXPORT_SCOPES } from './orderExport';

// An export that quietly includes or omits the wrong rows is worse than no
// export: it looks authoritative and gets handed to an accountant.

const o = (id: string, created_at: string, payment_status = 'paid', fulfillment_status = 'unfulfilled') =>
  ({ id, created_at, payment_status, fulfillment_status });

const ALL = [
  o('a', '2026-08-01T12:00:00Z', 'paid', 'fulfilled'),
  o('b', '2026-08-05T12:00:00Z', 'paid', 'unfulfilled'),
  o('c', '2026-08-10T12:00:00Z', 'pending', 'unfulfilled'),
  o('d', '2026-08-15T12:00:00Z', 'pending', 'cancelled'),
];
const ids = (rows: { id: string }[]) => rows.map(r => r.id);

describe('selectOrdersForExport', () => {
  it("returns the caller's on-screen rows untouched, order included", () => {
    // 'screen' must be exactly what the table shows, sort and all — re-deriving
    // it here is how the export and the table drift apart.
    const screen = [ALL[2], ALL[0]];
    expect(selectOrdersForExport(screen, ALL, { scope: 'screen' })).toEqual(screen);
  });

  it('ignores the on-screen filter for every other scope', () => {
    const screen = [ALL[0]];
    expect(ids(selectOrdersForExport(screen, ALL, { scope: 'all' }))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(selectOrdersForExport(screen, ALL, { scope: 'pending' }))).toEqual(['c', 'd']);
    expect(ids(selectOrdersForExport(screen, ALL, { scope: 'paid' }))).toEqual(['a', 'b']);
    expect(ids(selectOrdersForExport(screen, ALL, { scope: 'fulfilled' }))).toEqual(['a']);
    expect(ids(selectOrdersForExport(screen, ALL, { scope: 'cancelled' }))).toEqual(['d']);
  });

  it('treats "needs fulfillment" as paid AND unshipped, not merely unshipped', () => {
    // 'c' is unfulfilled but unpaid — shipping it would be giving stock away.
    expect(ids(selectOrdersForExport([], ALL, { scope: 'unfulfilled' }))).toEqual(['b']);
  });

  it('applies a date range inclusively at both ends', () => {
    const out = selectOrdersForExport([], ALL, { scope: 'all', from: '2026-08-05', to: '2026-08-10' });
    expect(ids(out)).toEqual(['b', 'c']);
  });

  it('supports an open-ended range in either direction', () => {
    expect(ids(selectOrdersForExport([], ALL, { scope: 'all', from: '2026-08-10' }))).toEqual(['c', 'd']);
    expect(ids(selectOrdersForExport([], ALL, { scope: 'all', to: '2026-08-05' }))).toEqual(['a', 'b']);
  });

  it('applies the date range to the on-screen scope too', () => {
    // "what I'm looking at, but only last month" shouldn't need the filters changed.
    const screen = [ALL[0], ALL[3]];
    expect(ids(selectOrdersForExport(screen, ALL, { scope: 'screen', to: '2026-08-01' }))).toEqual(['a']);
  });

  it('drops a row whose date cannot be parsed rather than guessing', () => {
    const bad = [o('x', 'not-a-date')];
    expect(selectOrdersForExport(bad, bad, { scope: 'all', from: '2026-01-01' })).toEqual([]);
    // ...but keeps it when no range is set, so it still appears somewhere.
    expect(ids(selectOrdersForExport(bad, bad, { scope: 'all' }))).toEqual(['x']);
  });

  it('falls back to the on-screen rows for an unknown scope', () => {
    const screen = [ALL[1]];
    // @ts-expect-error deliberately invalid, e.g. a stale value in state
    expect(selectOrdersForExport(screen, ALL, { scope: 'nonsense' })).toEqual(screen);
  });

  it('every scope except screen defines a matcher', () => {
    for (const s of EXPORT_SCOPES) {
      if (s.id !== 'screen') expect(typeof s.match, s.id).toBe('function');
    }
  });
});

describe('localDay', () => {
  it('formats as YYYY-MM-DD', () => {
    expect(localDay('2026-08-05T12:00:00Z')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('uses local time, not UTC, so evening orders keep their own date', () => {
    // The reason this exists: an order placed at 19:00 PT on the 4th is the 5th
    // in UTC, and comparing that against a locally-picked date shifts rows
    // across the boundary of an accounting period.
    const d = new Date(2026, 7, 4, 19, 0, 0);   // local 4 Aug, 19:00
    expect(localDay(d.toISOString())).toBe('2026-08-04');
  });

  it('returns empty for an unparseable date', () => {
    expect(localDay('nope')).toBe('');
  });
});

describe('exportFilename', () => {
  it('records the scope so a downloaded file is self-describing', () => {
    expect(exportFilename({ scope: 'paid' }, '2026-08-06')).toBe('7ohyea-orders-paid-2026-08-06.csv');
  });

  it('records the date range when one is set', () => {
    expect(exportFilename({ scope: 'all', from: '2026-08-01', to: '2026-08-31' }, '2026-08-06'))
      .toBe('7ohyea-orders-all-2026-08-01_2026-08-31-2026-08-06.csv');
  });

  it('marks an open-ended range rather than leaving a blank', () => {
    expect(exportFilename({ scope: 'all', from: '2026-08-01' }, '2026-08-06'))
      .toBe('7ohyea-orders-all-2026-08-01_end-2026-08-06.csv');
  });

  it('uses the caller label for the on-screen scope', () => {
    expect(exportFilename({ scope: 'screen' }, '2026-08-06', 'pending-search'))
      .toBe('7ohyea-orders-pending-search-2026-08-06.csv');
  });
});

describe('inDateRange', () => {
  const iso = '2026-08-05T12:00:00Z';

  it('is unbounded when neither end is set', () => {
    expect(inDateRange(iso)).toBe(true);
    expect(inDateRange('nonsense')).toBe(true);   // no range to fall outside of
  });

  it('includes both boundary days', () => {
    expect(inDateRange(iso, '2026-08-05', '2026-08-05')).toBe(true);
  });

  it('excludes days outside the range', () => {
    expect(inDateRange(iso, '2026-08-06')).toBe(false);
    expect(inDateRange(iso, undefined, '2026-08-04')).toBe(false);
  });

  it('excludes an unparseable date once a range is active', () => {
    expect(inDateRange('nonsense', '2026-01-01')).toBe(false);
  });
});
