// Guards on the Wix review import (2026_09_reviews_wix_all.sql).
//
// Static, like rpcGrants.test.ts and blogCovers.test.ts: it parses the migration
// rather than talking to a database, so it runs in CI where there are no
// Supabase credentials. Every failure it checks for is SILENT on the live site —
// a review attached to a product that does not exist simply never renders, and
// nothing anywhere reports it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS } from './products';

const FILE = '2026_09_reviews_wix_all.sql';
const sql = readFileSync(join(process.cwd(), 'supabase/migrations', FILE), 'utf8');

// Comments first, always — this file's own prose names the bugs it guards
// against, and matching raw text reports the explanation as the fault. Same
// reason cron.test.ts and dbFallback.test.ts strip them.
const code = sql.replace(/^\s*--.*$/gm, '');

// ('product-id', 'Name', 5::numeric,
const rows = [...code.matchAll(/\(\s*'([a-z0-9-]+)'\s*,\s*'((?:[^']|'')*)'\s*,\s*(\d)::numeric/g)]
  .map(m => ({ productId: m[1], name: m[2].replace(/''/g, "'"), rating: Number(m[3]) }));

describe('Wix review import', () => {
  it('parses every row', () => {
    // If the shape of the file changes and this drops to a handful, every other
    // assertion below passes vacuously.
    expect(rows.length).toBe(135);
  });

  it('attaches every review to a real product', () => {
    const ids = new Set(PRODUCTS.map(p => p.id));
    const orphans = [...new Set(rows.map(r => r.productId))].filter(id => !ids.has(id));
    // A mistyped id is invisible: /product/[id] is a dynamic route so nothing
    // 404s at build time, the review just never appears under any product and
    // no error is raised anywhere. Twenty ids were resolved by joining two
    // browser captures, which is exactly the kind of step that can go wrong
    // quietly.
    expect(orphans).toEqual([]);
  });

  it('covers all twenty products that had reviews on Wix', () => {
    expect(new Set(rows.map(r => r.productId)).size).toBe(20);
  });

  it('keeps the critical reviews', () => {
    // 124 five-star, nine four, one two, one one. An import that silently
    // dropped the unflattering ones would read as a suspiciously perfect
    // catalogue, and publishing only the good ones is not what the reviewers
    // wrote.
    expect(rows.filter(r => r.rating <= 2).length).toBe(2);
    expect(rows.filter(r => r.rating === 4).length).toBe(9);
  });

  it('guards on a date WINDOW, not an exact created_at', () => {
    // 🔴 The reason this matters, and why the earlier files' exact-date guard
    // could not be reused. 75 of these reviews are already in the database from
    // the per-product batches, which read their dates off the STOREFRONT
    // widget; this capture came from the dashboard, which renders in a
    // different timezone. Five rows differ by exactly one day, so an
    // exact-created_at guard inserts those five a second time.
    expect(code).toMatch(/created_at\s*>=\s*v\.created_at\s*-\s*interval\s*'1 day'/);
    expect(code).toMatch(/created_at\s*<\s*v\.created_at\s*\+\s*interval\s*'2 days'/);
    expect(code).toMatch(/where not exists/);
  });

  it('does not assert a row count that a fresh project cannot reach', () => {
    // The first version asserted 136 — the live count, which includes Samuel
    // Boileau on cherry-30, a review no longer in Wix and so not in this file.
    // Replaying the migrations onto a fresh project is the documented recovery
    // path, and it has only these 135, so the assertion rolled the whole import
    // back. Found by running the file against an empty scratch database.
    const asserted = code.match(/if n < (\d+) then/);
    expect(asserted).not.toBeNull();
    expect(Number(asserted![1])).toBeLessThanOrEqual(rows.length);
  });

  it('never dates an owner reply before the review it answers', () => {
    // Twelve did, by one day: the review carries Wix's displayed (site-local)
    // date and the reply its UTC timestamp, and the two disagree across a
    // midnight. On screen that is the shop replying to a review that did not
    // exist yet.
    const pairs = [...code.matchAll(
      /'(\d{4}-\d{2}-\d{2})'::timestamptz,\s*'(\d{4}-\d{2}-\d{2})'::timestamptz\)/g)];
    expect(pairs.length).toBeGreaterThan(50);      // it found the replies at all
    expect(pairs.filter(m => m[1] < m[2])).toEqual([]);
  });

  it('runs inside a transaction', () => {
    // 135 rows and an assertion at the end: a partial apply would be worse than
    // none, because the guard would then treat the half that landed as already
    // imported.
    expect(code).toMatch(/^begin;/m);
    expect(code).toMatch(/^commit;/m);
  });
});
