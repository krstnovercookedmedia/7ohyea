import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A customer's own order history.
 *
 * Reported as "the orders I made don't show in My account". Two defects, and the
 * second is a pattern this codebase has already been bitten by twice.
 *
 *   1. `.eq('email', user.email)` is case-SENSITIVE, while the RLS policy
 *      `orders_select_own` matches `lower(email) = lower(jwt email)` OR
 *      `user_id`. So the page's own filter was stricter than the policy: an
 *      order stored with different capitalisation, or linked by user_id under
 *      another address, was hidden from its owner.
 *
 *   2. The error was discarded, so a failed read rendered as "No orders yet" —
 *      indistinguishable from a customer who has never bought anything. Same
 *      rule as rowsOrFallback: what matters is whether the database ANSWERED.
 */
const ACCOUNT = 'src/app/account/page.tsx';
const DETAIL = 'src/app/account/orders/[id]/page.tsx';
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the order query is not stricter than the policy', () => {
  it('does not filter orders by email on the account page', () => {
    expect(strip(read(ACCOUNT))).not.toContain(".eq('email'");
  });

  it('does not filter by email on the order detail page either', () => {
    // There it was worse than hiding a row: it made a real order 404 for its
    // own owner.
    expect(strip(read(DETAIL))).not.toContain(".eq('email'");
  });

  it('still scopes the detail page to one order', () => {
    // RLS restricts WHICH orders are visible; the id says which one is wanted.
    expect(strip(read(DETAIL))).toContain(".eq('id', params.id)");
  });

  it('relies on a policy that actually exists and is case-insensitive', () => {
    // If the policy were dropped, removing the client filter would widen what a
    // signed-in customer can read. This asserts the thing being relied on.
    const dir = join(process.cwd(), 'supabase/migrations');
    const sql = readdirSync(dir).filter(f => f.endsWith('.sql'))
      .map(f => readFileSync(join(dir, f), 'utf8')).join('\n');
    const policies = sql.split('create policy orders_select_own').slice(1);
    expect(policies.length).toBeGreaterThan(0);
    // The last definition wins, so that is the one that matters.
    const live = policies[policies.length - 1];
    expect(live).toContain('lower(email)');
    expect(live).toContain('user_id');
    expect(live).toContain('for select');
  });
});

describe('an empty history is told apart from a failed read', () => {
  it('captures the error on the account page', () => {
    const code = strip(read(ACCOUNT));
    expect(code).toContain('if (error) setLoadFailed(true)');
  });

  it('says so, rather than "No orders yet"', () => {
    const src = read(ACCOUNT);
    expect(src).toContain("couldn&apos;t load your orders");
    expect(src).toContain('No orders yet.');
    // Both states exist and are distinct.
    expect(strip(src)).toContain('loadFailed && orders.length === 0');
  });

  it('uses maybeSingle on the detail page, not single', () => {
    // single() reports "no rows" as an error, so it cannot distinguish an order
    // that isn't theirs from a database that could not be reached.
    const code = strip(read(DETAIL));
    expect(code).toContain('.maybeSingle()');
    expect(code).not.toContain('.single()');
  });

  it('separates not-found from could-not-load on the detail page', () => {
    const code = strip(read(DETAIL));
    expect(code).toContain('if (error) { setLoadFailed(true); }');
    expect(code).toContain('else if (!data) { setNotFound(true); }');
  });

  it('explains the guest-checkout case in the empty state', () => {
    // A guest order under another address genuinely will not appear, which is
    // correct — but unexplained it just looks like the orders vanished.
    expect(read(ACCOUNT)).toContain('as a guest with a different email');
  });
});
