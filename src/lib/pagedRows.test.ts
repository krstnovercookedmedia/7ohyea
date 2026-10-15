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

  /*
   * 🔴 ORDERS — the second table to cross 1,000 rows, reported by the owner as
   * "the backend is maxing out at 1000 orders" with a photograph of the stat
   * card reading exactly that. He was right, and it was the same silent cap:
   * five separate reads, every one of them un-paged, each wrong in its own way
   * and none of them failing.
   */
  describe('🔴 every read of the orders table is paged', () => {
    const ORDER_READERS = [
      '../app/api/orders/route.ts',
      '../app/api/admin/customers/route.ts',
      '../app/api/admin/reports/route.ts',
      '../app/api/admin/overview/route.ts',
      './loyalty.ts',
    ];

    it('🔴 no un-paged read of orders is left anywhere', () => {
      // The invariant, not another per-route guard: one un-paged read is all
      // this class needs to survive, and it is silent wherever it is.
      for (const f of ORDER_READERS) {
        const src = noComments(read(f));
        const bare = [...src.matchAll(/from\('orders'\)\s*\.select\(/g)]
          // ⚠️ A FORWARD WINDOW, never a negative lookahead. The first draft
          // was `\.select\([^;]*?\)(?![^;]*\brange\()` and it reported this
          // file's own correctly-paged read as un-paged: the lazy quantifier
          // simply backtracks to a longer match where the lookahead happens to
          // hold, so the guard can always find *some* way to fire. A regex that
          // can talk itself into a match is worse than no regex.
          // ⚠️ The window stops at the NEXT `from('` rather than running a
          // flat 320 characters. The customers route puts its orders read and
          // its ledger read in one `Promise.all` array, so a fixed budget
          // reaches into the neighbour and finds *its* `.range(` — un-paging
          // the orders read then passed. Fourth time this file has had to
          // re-anchor for exactly this: two calls close together, a window
          // that spans both. Stop where it ends.
          .map(m => {
            const rest = src.slice(m.index + 10, m.index + 400);
            const next = rest.indexOf(".from('") >= 0 ? rest.indexOf(".from('")
              : rest.indexOf("from('") >= 0 ? rest.indexOf("from('") : rest.length;
            return { at: m.index, w: src.slice(m.index, m.index + 10 + next) };
          })
          .filter(({ w }) => !w.includes('.range('))
          // A head-count is unaffected by the cap — it returns a number, not rows.
          .filter(({ w }) => !w.includes('head: true'))
          // Single-row and id-bounded lookups cannot be truncated by a 1000 cap.
          .filter(({ w }) => !/\.(maybeSingle|single)\(|\.in\('id'|\.eq\('id'|\.limit\(/.test(w))
          // Writes select their own returned rows.
          .filter(({ at }) => !/\.(update|insert|upsert|delete)\(/.test(
            src.slice(Math.max(0, at - 120), at + 40)));
        expect(bare.map(({ w }) => w.slice(0, 90)), `un-paged orders read in ${f}`).toEqual([]);
      }
    });

    it('🔴 the Orders tab reports the DB count, never the rows it fetched', () => {
      // The exact number in the screenshot. `orders.length` and the real total
      // were the same expression until the table passed a thousand, at which
      // point the card could not show the discrepancy even in principle — the
      // Subscribers tab's bug, one table along.
      const route = noComments(read('../app/api/orders/route.ts'));
      expect(pagedRead(route, 'orders')).toBeGreaterThan(-1);
      expect(route).toMatch(/\btotal\b/);
      expect(route).toMatch(/\btruncated\b/);

      // ⚠️ The end anchor is searched FORWARD FROM the start one. `Pending
      // payment` is also an Overview card, which sits earlier in this 7,600
      // line file — so a bare `indexOf` of it returns a position *before* the
      // slice begins and hands back an empty string that matches nothing and
      // passes against anything. Slice to the boundary you mean, and check you
      // found it.
      const panel = noComments(read('../app/admin/page.tsx'));
      const from = panel.indexOf("label: 'Total orders'");
      expect(from).toBeGreaterThan(-1);
      const card = panel.slice(from, panel.indexOf("label: 'Pending payment'", from));
      expect(card.length).toBeGreaterThan(10);
      expect(card).toMatch(/totalOrders/);
      // 🔴 The mutation that quietly restores the bug: the card falling back to
      // the array it was always computed from, with the real total fetched and
      // ignored. Every other assertion here passes against it.
      expect(card).not.toMatch(/value:\s*orders\.length/);
    });

    it('🔴 a short list SAYS it is short', () => {
      // A capped list that presents itself as whole is the entire fault. The
      // three remaining cards and the money line are all computed from what was
      // fetched, so the notice is what keeps them honest.
      //
      // ⚠️ Sliced to OrdersSection, and anchored on what the notice SAYS. A
      // bare `/truncated &&/` over the whole 7,600-line panel passed with the
      // notice deleted — the campaign recipient panels carry their own
      // truncation flags further down, so the guard was reading someone else's
      // feature. Slice to the boundary you mean.
      const panel = noComments(read('../app/admin/page.tsx'));
      const at = panel.indexOf('function OrdersSection');
      expect(at).toBeGreaterThan(-1);
      const section = panel.slice(at, panel.indexOf('\nfunction ', at + 10));
      expect(section.length).toBeGreaterThan(1000);
      expect(section).toMatch(/truncated\s*&&/);
      expect(section).toMatch(/Showing the newest/);
    });

    it('🔴 Reports REFUSES a truncated range rather than under-reporting it', () => {
      // Its own standing rule: a wrong number that looks right is worse than a
      // screen admitting it is broken. Understating revenue by an unknown
      // amount is exactly that, and nobody goes looking for a plausible figure.
      const route = noComments(read('../app/api/admin/reports/route.ts'));
      const at = pagedRead(route, 'orders');
      expect(at).toBeGreaterThan(-1);
      const after = route.slice(at);
      expect(after).toMatch(/ordersRes\.truncated/);
      // Refused, not merely noted.
      const guard = after.slice(after.indexOf('ordersRes.truncated'));
      expect(guard.slice(0, 700)).toMatch(/status:\s*500/);
    });

    it('🔴 loyalty expiry REFUSES to judge inactivity on a partial read', () => {
      // The one place the cap does not merely understate a figure: this map is
      // what `/api/cron/loyalty-expire` clears balances on, so a truncated read
      // reads as a customer who has not touched the store in a year. Returning
      // the empty map makes the cron a no-op, which is the safe direction — a
      // skipped run costs a day, a wrong one costs the customer their points.
      const src = noComments(read('./loyalty.ts'));
      const fn = src.slice(src.indexOf('export async function getAccountActivity'));
      const body = fn.slice(0, fn.indexOf('\nexport '));
      expect(body.length).toBeGreaterThan(200);
      expect(body).toMatch(/\.truncated/);
      expect(body).toMatch(/reportError\(\s*'loyalty\.activity\.partial'/);
      // 🔴 It must bail BEFORE summing, or it reports a confident balance built
      // from rows it knows are incomplete.
      const bail = body.indexOf('return m;');
      expect(bail).toBeGreaterThan(-1);
      expect(body.indexOf('cur.balance +=')).toBeGreaterThan(bail);
    });
  });
});
