import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

// Bulk "mark paid / not paid" on the Orders table.
//
// This is the most consequential bulk action in the panel. Marking paid writes
// the loyalty ledger and flips an order's whole downstream state; unmarking
// reverses points but deliberately does NOT release stock, because the order is
// pending again rather than cancelled. Getting the *scope* wrong doesn't fail
// loudly — it quietly does the right thing to the wrong rows.
//
// Source assertions, like selection.test.ts, because this lives inside a
// 6000-line client component that can't be imported.

const SRC = readFileSync(path.join(process.cwd(), 'src', 'app', 'admin', 'page.tsx'), 'utf8');
/** Comments stripped — the prose describing these hazards is not the hazards. */
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** One section's source, bounded by the next top-level function. */
function sectionBody(name: string): string {
  const start = CODE.indexOf(`function ${name}`);
  if (start < 0) throw new Error(`${name} not found`);
  const next = CODE.indexOf('\nfunction ', start + 1);
  return CODE.slice(start, next < 0 ? undefined : next);
}

const ORDERS = sectionBody('OrdersSection');

describe('the bulk action is scoped to the rows on screen', () => {
  it('lives inside OrdersSection', () => {
    // Guards every assertion below: an empty or truncated slice would make them
    // all pass for the wrong reason.
    expect(ORDERS.length).toBeGreaterThan(2000);
    expect(ORDERS).toContain('bulkPay');
  });

  it('derives the shown list from the filtered+sorted rows', () => {
    // From `sorted`, never `orders`. Deriving it from the raw table would tick
    // rows the operator cannot see and then mark them paid.
    expect(ORDERS).toMatch(/const shownIds = sorted\.map\(o => o\.id\)/);
    expect(ORDERS).not.toMatch(/const shownIds = (?:orders|visible)\.map/);
  });

  it('acts on the intersection, never the raw selection', () => {
    expect(ORDERS).toMatch(/const selectedShown = shownIds\.filter\(id => selected\.has\(id\)\)/);
    expect(ORDERS).toMatch(/const ids = selectedShown;/);
  });

  it('unticking select-all clears only the visible rows', () => {
    // `next.delete` over shownIds, not `new Set()`. Wiping everything would
    // discard rows chosen under a different filter with no sign it happened.
    expect(ORDERS).toMatch(/if \(allShownSelected\) next\.delete\(id\); else next\.add\(id\)/);
    expect(ORDERS).not.toMatch(/toggleAllShown = \(\) => setSelected\(new Set\(\)\)/);
  });

  it('says so when rows are selected that it is not acting on', () => {
    // A filter change can leave rows selected off screen. Acting on them would
    // be wrong; ignoring them silently is confusing. So it names them.
    expect(ORDERS).toMatch(/selected\.size > selectedShown\.length/);
  });
});

describe('the write path', () => {
  it('confirms, and names the count and the consequence', () => {
    expect(ORDERS).toMatch(/confirm\(`Mark \$\{n\} order/);
    // Unmarking is the one people misjudge: it reverses points but keeps the
    // stock reservation, because the order is pending again, not cancelled.
    expect(ORDERS).toMatch(/Stock stays reserved/);
  });

  it('checks res.ok on every write', () => {
    // 🔴 aFetch does NOT throw on a 4xx. Counting a rejected write as done is
    // how a bulk action reports success over orders it never touched — the same
    // mistake the campaign sender made with sendEmail's false return.
    expect(ORDERS).toMatch(/if \(!res\.ok\) failed\.push/);
  });

  it('is sequential, not a Promise.all', () => {
    // Each PATCH writes the loyalty ledger and may send a customer email. Fifty
    // at once races the ledger's idempotency indexes and Resend's rate limit at
    // the same time.
    const body = ORDERS.slice(ORDERS.indexOf('const bulkPay'), ORDERS.indexOf('const bulkPay') + 2000);
    expect(body).toMatch(/for \(let i = 0; i < ids\.length; i\+\+\)/);
    expect(body).not.toMatch(/Promise\.all/);
  });

  it('does not reload the whole table once per order', () => {
    // patch() calls load() after every write. Reusing it for a batch of fifty
    // would refetch the order list fifty times.
    const body = ORDERS.slice(ORDERS.indexOf('const bulkPay'), ORDERS.indexOf('const bulkPay') + 2000);
    expect(body).not.toMatch(/await patch\(/);
    expect(body).toMatch(/await load\(\);/);
  });

  it('leaves failures selected so they can be retried', () => {
    // Clearing the whole selection after a partial failure means finding the
    // ones that did not take, by hand, out of a table that now looks the same.
    expect(ORDERS).toMatch(/if \(!failed\.includes\(id\)\) next\.delete\(id\)/);
  });

  it('reports a partial failure rather than reporting success', () => {
    expect(ORDERS).toMatch(/failed\.length \? |if \(failed\.length\)/);
  });
});
