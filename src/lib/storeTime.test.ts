import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { STORE_TZ, storeDayKey, startOfStoreDay, storeDaysAgo, storeTimeOfDay } from './storeTime';

const SRC = join(process.cwd(), 'src');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the store’s day is a Pacific day', () => {
  it('uses the same zone as the dispatch cutoff', () => {
    // Two answers to "what day is it for this business" would eventually
    // disagree, and the countdown's is the one already on customer screens.
    expect(STORE_TZ).toBe('America/Vancouver');
  });

  it('🔴 an evening order belongs to the day it was placed', () => {
    // The bug: 18:00 Pacific on the 17th is 01:00 UTC on the 18th, so a UTC
    // key charted it on the following day and "orders today" reset at 5pm
    // while the shop was still taking orders.
    expect(storeDayKey(new Date('2026-09-18T01:00:00Z'))).toBe('2026-09-17');
    expect(storeDayKey(new Date('2026-09-18T06:59:00Z'))).toBe('2026-09-17');
    // And the moment it really does become tomorrow: 00:00 Pacific = 07:00 UTC
    // while daylight saving is in force.
    expect(storeDayKey(new Date('2026-09-18T07:00:00Z'))).toBe('2026-09-18');
  });

  it('startOfStoreDay lands on local midnight, not UTC midnight', () => {
    const start = startOfStoreDay(new Date('2026-09-18T01:00:00Z'));
    // 17 Sep 2026 00:00 PDT is 07:00Z.
    expect(start.toISOString()).toBe('2026-09-17T07:00:00.000Z');
    // Anything on that store-day is at or after it; the instant before is not.
    expect(new Date('2026-09-18T01:00:00Z') >= start).toBe(true);
    expect(new Date('2026-09-17T06:59:59Z') >= start).toBe(false);
  });

  it('⚠️ is right on both sides of a daylight-saving change', () => {
    // The reason this measures the offset instead of adding a constant: a
    // hardcoded −8 is wrong for eight months of the year, and −7 is wrong for
    // the other four.
    // 🔴 The dates are in 2025 ON PURPOSE. British Columbia adopted permanent
    // UTC−7 and its clocks did NOT go back on 1 Nov 2026 (tzdata 2026b). This
    // test said "Pacific returns to standard time on 1 Nov 2026" and expected
    // UTC−8 for Nov 2026 — true under the sandbox's older tzdata (2025c), false
    // under CI's newer Node, so it failed in CI and passed locally. The CODE was
    // right throughout: it measures the offset, which is precisely why it
    // followed the law change with no edit. A real DST change both tzdata
    // versions agree on is the 2 Nov 2025 one.
    expect(startOfStoreDay(new Date('2025-10-20T12:00:00Z')).toISOString())
      .toBe('2025-10-20T07:00:00.000Z');   // PDT, UTC−7
    expect(startOfStoreDay(new Date('2025-11-20T12:00:00Z')).toISOString())
      .toBe('2025-11-20T08:00:00.000Z');   // PST, UTC−8
  });

  it('counts whole days back from the start of today', () => {
    const now = new Date('2026-09-18T01:00:00Z');       // 17 Sep, 18:00 PDT
    expect(storeDaysAgo(0, now).toISOString()).toBe('2026-09-17T07:00:00.000Z');
    expect(storeDaysAgo(7, now).toISOString()).toBe('2026-09-10T07:00:00.000Z');
  });
});

describe('the admin aggregates read it', () => {
  const read = (...p: string[]) => strip(readFileSync(join(SRC, ...p), 'utf8'));

  it('🔴 Overview’s "today" is the store’s day', () => {
    const route = read('app', 'api', 'admin', 'overview', 'route.ts');
    expect(route).toMatch(/startOfStoreDay\(\)/);
    // The exact expression that caused it. Left in, the counter resets at 5pm.
    expect(route).not.toMatch(/setUTCHours\(0, ?0, ?0, ?0\)/);
  });

  it('🔴 Reports buckets on the store’s day', () => {
    const route = read('app', 'api', 'admin', 'reports', 'route.ts');
    const fn = route.slice(route.indexOf('function bucket'), route.indexOf('export async function GET'));
    expect(fn).toMatch(/storeDayKey\(d\)/);
    // ⚠️ The bug is reading the INCOMING INSTANT in UTC — `d.getUTCDate()` and
    // friends — not the spelling `getUTC*` itself. The Monday anchor below is
    // built FROM the store-local key at UTC noon and reads it with getUTCDay
    // deliberately, so a blanket ban on the spelling fails against correct
    // code. It did, on the first run of this test.
    expect(fn).not.toMatch(/\bd\.getUTC/);
    expect(fn).not.toMatch(/timeZone: 'UTC' \}\)\s*;?\s*\}\s*$/);
  });
});

describe('dates render in Canadian format', () => {
  it('⚠️ no toLocale*String call is left without a locale', () => {
    // Without one the browser's own locale decides, so an admin on a US-locale
    // machine reads 09/18/2026 while the next person reads 2026-09-18 — and a
    // date is exactly the value where that ambiguity costs something.
    const files: string[] = [];
    (function walk(dir: string) {
      for (const e of readdirSync(dir)) {
        const full = join(dir, e);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(e) && !/\.test\.tsx?$/.test(e)) files.push(full);
      }
    })(SRC);

    const offenders: string[] = [];
    for (const f of files) {
      const src = strip(readFileSync(f, 'utf8'));
      // Only the DATE/TIME formatters. `Number.toLocaleString()` with no locale
      // is harmless here — en-CA and en-US group integers identically — and
      // sweeping it up would make this fail on point balances.
      for (const m of src.matchAll(/toLocale(Date|Time)String\(\s*\)/g)) {
        offenders.push(`${f.replace(SRC, 'src')}:${src.slice(0, m.index).split('\n').length}`);
      }
      // `toLocaleString()` on a Date, i.e. `new Date(...).toLocaleString()`.
      for (const m of src.matchAll(/new Date\([^)]*\)\.toLocaleString\(\s*\)/g)) {
        offenders.push(`${f.replace(SRC, 'src')}:${src.slice(0, m.index).split('\n').length}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

// ── the order timestamp in /admin ───────────────────────────────────────────
// Kristine, 2026-09-22: "can we add in admin a time stamp when the order is
// made". The Orders table showed `Sep 22` and nothing finer.

describe('storeTimeOfDay', () => {
  it('🔴 renders the STORE\u2019s clock, not the reader\u2019s', () => {
    // 01:00 UTC on the 18th is 18:00 Pacific on the 17th. A bare browser
    // format would print this as the 18th for a reader further east, so the
    // row and the Overview\u2019s "Orders today" above it would disagree about
    // which day an order belongs to — the exact bug storeDayKey exists to
    // prevent, reintroduced one column over.
    const out = storeTimeOfDay('2026-09-18T01:00:00Z');
    expect(out).toMatch(/6:00/);
    expect(out).toMatch(/p\.?m\.?/i);
  });

  it('⚠️ names the zone, because it is not the reader\u2019s own', () => {
    // "6:00 p.m." is only unambiguous to somebody who already knows which
    // clock it is on, and the whole point is that it is not theirs.
    expect(storeTimeOfDay('2026-09-18T01:00:00Z')).toMatch(/PDT|PST/);
  });

  it('tracks daylight saving rather than freezing a label', () => {
    // A hardcoded offset or a literal "PT" is wrong for part of the year, and
    // the days it is wrong are exactly the days nobody is checking.
    expect(storeTimeOfDay('2026-07-15T19:00:00Z')).toMatch(/PDT/);
    expect(storeTimeOfDay('2026-01-15T20:00:00Z')).toMatch(/PST/);
  });

  it('the admin renders it through this, not a bare browser format', () => {
    const admin = readFileSync(join(SRC, 'app/admin/page.tsx'), 'utf8');
    expect(admin).toMatch(/storeTimeOfDay\(o\.created_at\)/);
  });

  it('🔴 the CSV export agrees with the screen', () => {
    // It was `iso.slice(0, 10)` — the UTC date — so every order placed after
    // 5pm Pacific exported on the FOLLOWING day, disagreeing with the Orders
    // table, the Overview count and the Reports chart. A spreadsheet is where
    // that gets reconciled against a bank statement.
    const csv = strip(readFileSync(join(SRC, 'lib/csv.ts'), 'utf8'));
    expect(csv).not.toMatch(/iso\.slice\(0, ?10\)/);
    expect(csv).toMatch(/storeDayKey\(/);
  });
});
