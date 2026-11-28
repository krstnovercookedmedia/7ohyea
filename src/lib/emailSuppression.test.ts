import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const reportError = vi.fn();
vi.mock('./report', () => ({ reportError: (...a: unknown[]) => reportError(...a) }));
vi.mock('./supabase', () => ({ createServiceClient: () => { throw new Error('pass a fake client'); } }));

import {
  suppressedAmong, filterSuppressed, isSuppressed, suppress, clearSuppression,
  isMissingTable, _resetSuppressionReport, SUPPRESSION_MIGRATION,
} from './emailSuppression';

/** A tiny stand-in for the bits of supabase-js these helpers call. */
function fakeSb(opts: { rows?: string[]; error?: { code?: string; message: string } } = {}) {
  const calls: { op: string; arg?: unknown }[] = [];
  const result = () => (opts.error ? { data: null, error: opts.error } : { data: (opts.rows || []).map(email => ({ email })), error: null });
  const sb = {
    from: () => ({
      select: () => ({
        in: (_c: string, v: string[]) => { calls.push({ op: 'in', arg: v }); return Promise.resolve(result()); },
        range: () => Promise.resolve({ ...result(), count: opts.rows?.length ?? 0 }),
      }),
      upsert: (row: unknown) => { calls.push({ op: 'upsert', arg: row }); return Promise.resolve({ error: opts.error ?? null }); },
      delete: () => ({ eq: (_c: string, v: string) => { calls.push({ op: 'delete', arg: v }); return Promise.resolve({ error: opts.error ?? null }); } }),
    }),
  };
  return { sb: sb as never, calls };
}

beforeEach(() => { reportError.mockReset(); _resetSuppressionReport(); });

describe('suppression reads', () => {
  it('matches case-insensitively and lowercases what it asks for', async () => {
    const { sb, calls } = fakeSb({ rows: ['bob@example.com'] });
    const r = await suppressedAmong(['Bob@Example.com', 'amy@example.com'], sb);
    expect(r.error).toBeNull();
    expect([...r.suppressed]).toEqual(['bob@example.com']);
    expect(calls[0].arg).toEqual(['bob@example.com', 'amy@example.com']);
  });

  it('filterSuppressed splits allowed from skipped, keeping the caller\'s spelling', async () => {
    const { sb } = fakeSb({ rows: ['bob@example.com'] });
    const r = await filterSuppressed(['BOB@example.com', 'amy@example.com'], sb);
    expect(r.allowed).toEqual(['amy@example.com']);
    expect(r.skipped).toEqual(['BOB@example.com']);
  });

  it('isSuppressed answers for one address', async () => {
    const { sb } = fakeSb({ rows: ['x@example.com'] });
    expect((await isSuppressed(' X@example.com ', sb)).suppressed).toBe(true);
  });

  it('reads the whole list (paged) above the in() chunk size', async () => {
    const many = Array.from({ length: 250 }, (_, i) => `p${i}@example.com`);
    const { sb, calls } = fakeSb({ rows: ['p7@example.com'] });
    const r = await suppressedAmong(many, sb);
    expect(calls.find(c => c.op === 'in')).toBeUndefined();
    expect([...r.suppressed]).toEqual(['p7@example.com']);
  });
});

describe('fails safe on a missing table, but not on a real failure', () => {
  it('recognises both missing-table codes', () => {
    expect(isMissingTable({ code: '42P01' })).toBe(true);
    expect(isMissingTable({ code: 'PGRST205' })).toBe(true);
    expect(isMissingTable({ code: '57014', message: 'timeout' })).toBe(false);
  });

  it('a missing table reads as nobody suppressed, reported ONCE, alert:false, naming the migration', async () => {
    const { sb } = fakeSb({ error: { code: '42P01', message: 'relation "public.email_suppressions" does not exist' } });
    const a = await suppressedAmong(['a@example.com'], sb);
    const b = await suppressedAmong(['b@example.com'], sb);
    expect(a.error).toBeNull();
    expect(b.suppressed.size).toBe(0);
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(String(reportError.mock.calls[0][1])).toContain(SUPPRESSION_MIGRATION);
    expect(reportError.mock.calls[0][2]).toMatchObject({ alert: false });
  });

  it('any other failure is returned as an error so a sender can refuse', async () => {
    const { sb } = fakeSb({ error: { code: '57014', message: 'canceling statement due to statement timeout' } });
    const r = await suppressedAmong(['a@example.com'], sb);
    expect(r.error).toMatch(/timeout/);
  });
});

describe('writes', () => {
  it('suppress stores lowercased and never overwrites the original row', async () => {
    const { sb, calls } = fakeSb();
    expect(await suppress(' Bob@Example.com ', 'unsubscribe', sb)).toBe(true);
    expect(calls[0]).toEqual({ op: 'upsert', arg: { email: 'bob@example.com', reason: 'unsubscribe' } });
  });

  it('suppress on a missing table is false, reported, and does not throw', async () => {
    const { sb } = fakeSb({ error: { code: 'PGRST205', message: "Could not find the table 'public.email_suppressions' in the schema cache" } });
    expect(await suppress('a@example.com', 'unsubscribe', sb)).toBe(false);
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it('clearSuppression deletes the lowercased address', async () => {
    const { sb, calls } = fakeSb();
    await clearSuppression('A@Example.com', sb);
    expect(calls[0]).toEqual({ op: 'delete', arg: 'a@example.com' });
  });
});

// ── Wiring: every path that ADDS a subscriber or SENDS marketing honours it ──
const SRC = join(process.cwd(), 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/[^\n]*$/gm, '');

describe('wiring', () => {
  it('unsubscribe deletes FIRST, then suppresses, and the suppress cannot stop the delete', () => {
    const s = read('app/api/unsubscribe/route.ts');
    const del = s.indexOf(".from('subscribers').delete()");
    const sup = s.indexOf("suppress(email, 'unsubscribe')");
    expect(del).toBeGreaterThan(-1);
    expect(sup).toBeGreaterThan(del);
    // Outside the try that guards the delete.
    expect(s.slice(del, sup)).toMatch(/catch\s*\{\s*ok\s*=\s*false;\s*\}/);
  });

  it('the public form and the checkout box clear the suppression (fresh consent)', () => {
    expect(read('app/api/subscribe/route.ts')).toMatch(/clearSuppression\(email,/);
    const orders = read('app/api/orders/route.ts');
    const at = orders.indexOf('clearSuppression(subEmail');
    expect(at).toBeGreaterThan(-1);
    // Inside the explicit-true opt-in branch, before the upsert.
    expect(orders.lastIndexOf('body.subscribe === true', at)).toBeGreaterThan(-1);
    expect(orders.indexOf(".from('subscribers').upsert(", at)).toBeGreaterThan(at);
  });

  it('the admin import SKIPS suppressed addresses (not consent) and reports the count', () => {
    const s = read('app/api/admin/subscribers/route.ts');
    const put = s.slice(s.indexOf('export async function PUT'), s.indexOf('export async function DELETE'));
    expect(put).toContain('filterSuppressed(emails');
    expect(put).not.toContain('clearSuppression');
    expect(put).toMatch(/suppressed,/);
    expect(put.indexOf('filterSuppressed(')).toBeLessThan(put.indexOf(".from('subscribers').upsert("));
  });

  it('campaigns filter at queue time AND re-check per slice before sending', () => {
    const s = read('app/api/admin/campaigns/route.ts');
    expect(s).toContain('filterSuppressed(listed');
    const drain = s.slice(s.indexOf('async function drain'));
    const check = drain.indexOf('suppressedAmong(');
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(drain.indexOf('sendEmail(row.email'));
  });

  it('the migration creates a server-only table and the dedup column', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase', 'migrations', SUPPRESSION_MIGRATION), 'utf8')
      .replace(/--[^\n]*/g, '');
    expect(sql).toMatch(/create table if not exists public\.email_suppressions/);
    expect(sql).toMatch(/email\s+text primary key/);
    expect(sql).toMatch(/enable row level security/);
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).toMatch(/add column if not exists reorder_reminded_at timestamptz/);
  });
});
