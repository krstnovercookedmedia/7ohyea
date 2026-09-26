import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { fetchAllRows, PAGE_SIZE, MAX_ROWS, type PageResult } from './pagedRows';

/**
 * Reading past Supabase's silent 1000-row cap.
 *
 * Every property here is about the SAME failure: a truncated read that looks
 * exactly like a complete one. The cap raises no error and sets no flag, so
 * nothing downstream can tell 1,000-of-1,200 from 1,000-of-1,000 — which is
 * how a campaign reached 1,000 people and reported a 100% success rate.
 */

/** A fake table of `n` rows served through a server that caps every page. */
function table(n: number, { cap = 1000, countIs = n as number | null } = {}) {
  const calls: [number, number][] = [];
  const rows = Array.from({ length: n }, (_, i) => ({ email: `p${i}@example.com` }));
  const page = (from: number, to: number): PromiseLike<PageResult<{ email: string }>> => {
    calls.push([from, to]);
    const want = to - from + 1;
    return Promise.resolve({
      data: rows.slice(from, from + Math.min(want, cap)),
      error: null,
      count: countIs,
    });
  };
  return { page, calls, rows };
}

describe('fetchAllRows', () => {
  it('🔴 returns ALL 1,200 rows when the server caps each page at 1,000', async () => {
    // The live bug, in one assertion. 1,193 imported plus signups is ~1,200,
    // and the un-paged read returned exactly 1,000 of them.
    const { page } = table(1200);
    const got = await fetchAllRows(page);
    expect(got.rows).toHaveLength(1200);
    expect(got.total).toBe(1200);
    expect(got.truncated).toBe(false);
    expect(got.error).toBeNull();
  });

  it('🔴 total is the DATABASE count, never the number of rows fetched', async () => {
    // Reporting `rows.length` as the total is what made the Subscribers tab
    // say 1000: it printed how many it had managed to read as how many exist,
    // so the screen could not show the discrepancy even in principle.
    const { page } = table(1200, { cap: 1000 });
    const got = await fetchAllRows(page, { max: 1000 });
    expect(got.rows).toHaveLength(1000);
    expect(got.total).toBe(1200);
    expect(got.truncated).toBe(true);
  });

  it('does not page at all when everything fits in the first page', async () => {
    const { page, calls } = table(12);
    const got = await fetchAllRows(page);
    expect(got.rows).toHaveLength(12);
    expect(calls).toHaveLength(1);
    expect(got.truncated).toBe(false);
  });

  it('asks for exactly PAGE_SIZE rows per request, from the right offset', async () => {
    const { page, calls } = table(2500);
    await fetchAllRows(page);
    expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('handles an empty table without a second request', async () => {
    const { page, calls } = table(0);
    const got = await fetchAllRows(page);
    expect(got.rows).toEqual([]);
    expect(got.total).toBe(0);
    expect(got.truncated).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('an explicit count of 0 reports 0', async () => {
    // ⚠️ This does NOT pin `??` against `||`, and an earlier version of this
    // test claimed it did. The two differ only when the count is 0 while rows
    // exist, which no database can return — so a mutation between them
    // survives, correctly. Building the case and watching the mutant live is
    // what showed the claim was false; the assertion is kept for the plain
    // behaviour it does check.
    const { page } = table(0, { countIs: 0 });
    expect((await fetchAllRows(page)).total).toBe(0);
  });

  it('falls back to the row count when the caller forgot the exact count', async () => {
    // Degrades to today's single-page behaviour rather than throwing: a caller
    // that omits `{ count: 'exact' }` gets one page, which is what it would
    // have got anyway.
    const { page, calls } = table(1200, { countIs: null });
    const got = await fetchAllRows(page);
    expect(got.rows).toHaveLength(1000);
    expect(got.total).toBe(1000);
    expect(calls).toHaveLength(1);
  });

  it('🔴 stops at `max` and says it was truncated', async () => {
    const { page } = table(5000);
    const got = await fetchAllRows(page, { max: 2000 });
    expect(got.rows).toHaveLength(2000);
    expect(got.truncated).toBe(true);
  });

  it('never asks for a row beyond `max`', async () => {
    const { page, calls } = table(5000);
    await fetchAllRows(page, { max: 1500 });
    expect(calls).toEqual([[0, 999], [1000, 1499]]);
  });

  it('🔴 a failed FIRST page reports the error and returns nothing', async () => {
    const page = () => Promise.resolve({ data: null, error: { message: 'boom' }, count: null });
    const got = await fetchAllRows(page);
    expect(got.rows).toEqual([]);
    expect(got.error).toBe('boom');
    // 🔴 Truncated, not "complete and empty". An empty list and an unreadable
    // one must never be the same answer — the `dbFallback.ts` rule.
    expect(got.truncated).toBe(true);
  });

  it('🔴 a failed LATER page keeps what it has AND reports truncated', async () => {
    // The dangerous one: 1,000 rows in hand looks like a perfectly good read.
    let n = 0;
    const page = (from: number, to: number): PromiseLike<PageResult<{ email: string }>> => {
      if (n++ === 0) {
        return Promise.resolve({
          data: Array.from({ length: to - from + 1 }, (_, i) => ({ email: `p${i}@example.com` })),
          error: null, count: 1200,
        });
      }
      return Promise.resolve({ data: null, error: { message: 'timeout' }, count: 1200 });
    };
    const got = await fetchAllRows(page);
    expect(got.rows).toHaveLength(1000);
    expect(got.truncated).toBe(true);
    expect(got.error).toBe('timeout');
  });

  it('🔴 an empty in-range page breaks the loop instead of spinning for ever', async () => {
    // A count that outruns the rows would otherwise ask for the same offset
    // until the request's time budget ran out.
    let n = 0;
    const page = (from: number, to: number): PromiseLike<PageResult<{ email: string }>> => {
      n++;
      if (n > 50) throw new Error('looped');
      if (n === 1) {
        return Promise.resolve({
          data: Array.from({ length: to - from + 1 }, (_, i) => ({ email: `p${i}@example.com` })),
          error: null, count: 9999,
        });
      }
      return Promise.resolve({ data: [], error: null, count: 9999 });
    };
    const got = await fetchAllRows(page);
    expect(n).toBe(2);
    expect(got.rows).toHaveLength(1000);
    expect(got.truncated).toBe(true);
  });

  it('PAGE_SIZE matches the cap it exists to work around', () => {
    // Asking for MORE than the server will give is the trap this replaces:
    // a short page then reads as "that was the last one".
    expect(PAGE_SIZE).toBe(1000);
    expect(MAX_ROWS).toBeGreaterThan(10_000);
  });

  it('⚠️ stays import-free', () => {
    const src = readFileSync(new URL('./pagedRows.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/^import /m);
  });
});

describe('the callers actually page', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const noComments = (s: string) =>
    s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  /**
   * The offset of the `fetchAllRows` call that reads `table`.
   *
   * ⚠️ Anchored on WHICH TABLE, not on position. A bare
   * `indexOf('fetchAllRows<')` finds whichever paged read happens to come
   * first in the file — and when the campaign route gained a second one for
   * the recipients report, that assertion started checking the wrong call and
   * failed against perfectly correct code. `indexOf("from('subscribers')")`
   * has the mirror problem: the readiness head-count sits above the paged read.
   * Name what you mean.
   */
  const pagedRead = (src: string, table: string) => {
    for (const m of src.matchAll(/fetchAllRows</g)) {
      // ⚠️ The window stops at this call's OWN `.range(` rather than running a
      // fixed number of characters. Two paged reads sitting close together —
      // which `neverQueuedFor` has — put the second one's table inside the
      // first one's window, so a character budget locks onto the wrong call
      // and then fails against perfectly correct code. Third time this file
      // has had to re-anchor: name what you mean, and stop where it ends.
      const end = src.indexOf('.range(', m.index);
      if (end > -1 && src.slice(m.index, end).includes(`from('${table}')`)) return m.index;
    }
    return -1;
  };

  it('🔴 the campaign sender reads the WHOLE list', async () => {
    // Un-paged, a send reaches 1,000 people, records 1,000 recipients and
    // reports 100% success. The ~200 never emailed appear in no table at all.
    const route = noComments(read('../app/api/admin/campaigns/route.ts'));
    const at = pagedRead(route, 'subscribers');
    expect(at, 'the campaign sender does not page the list').toBeGreaterThan(-1);
    // The read must go THROUGH the helper, not sit beside a call to it.
    const stmt = route.slice(at, at + 300);
    expect(stmt).toMatch(/from\('subscribers'\)/);
    expect(stmt).toMatch(/range\(from,\s*to\)/);
    expect(stmt).toMatch(/count:\s*'exact'/);
  });

  it('🔴 a truncated or failed list REFUSES the send', () => {
    // A campaign is not resumable from outside: everyone who got it has got
    // it, so a partial send cannot be retried without emailing them twice.
    const route = noComments(read('../app/api/admin/campaigns/route.ts'));
    // ⚠️ Forward from the paged read to the campaign INSERT — `from('campaigns')`
    // alone matches the in-flight check ABOVE the read, so slicing to it gives
    // an empty window that matches nothing and passes against anything.
    const at = pagedRead(route, 'subscribers');
    const insert = route.indexOf("from('campaigns').insert", at);
    expect(at).toBeGreaterThan(-1);
    expect(insert).toBeGreaterThan(at);
    const body = route.slice(at, insert);
    expect(body).toMatch(/all\.error/);
    expect(body).toMatch(/all\.truncated/);
    expect(body).toMatch(/status:\s*(400|500)/);
  });

  it('🔴 the Subscribers tab reports the DB count, not what it fetched', () => {
    const route = noComments(read('../app/api/admin/subscribers/route.ts'));
    expect(route).toMatch(/fetchAllRows/);
    expect(route).toMatch(/total:\s*all\.total/);
    expect(route).not.toMatch(/total:\s*rows\.length/);
  });

  it('⚠️ no subscriber read is left un-paged', () => {
    // One un-paged read is all it takes for this class to survive, and it
    // fails silently wherever it is.
    for (const f of [
      '../app/api/admin/subscribers/route.ts',
      '../app/api/admin/campaigns/route.ts',
      './subscriberDigest.ts',
    ]) {
      const src = noComments(read(f));
      // A bare select on subscribers with neither a range nor an exact-count
      // head request is the shape that silently truncates.
      const bare = [...src.matchAll(/from\('subscribers'\)\s*\.select\([^)]*\)(?![^;]*\brange\()/g)]
        .filter(m => !src.slice(m.index, m.index + 160).includes('head: true'))
        // upsert/delete chains select their own returned rows; they are writes.
        .filter(m => !src.slice(Math.max(0, m.index - 80), m.index).match(/upsert|delete/));
      expect(bare.map(m => m[0]), `un-paged subscribers read in ${f}`).toEqual([]);
    }
  });
});
