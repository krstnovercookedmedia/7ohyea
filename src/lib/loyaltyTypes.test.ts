import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// `loyalty_points.type` is guarded by a check constraint, so writing a type the
// constraint doesn't list is rejected by the database. Every caller treats
// loyalty as best-effort — the point is that a third-party failure must never
// break checkout — which means such a rejection is swallowed and the feature
// looks like it worked while doing nothing at all.
//
// This has bitten twice. 'reverse_referral' needed 2026_07_loyalty_referral_clawback.sql
// and 'reverse_review' needed 2026_08_loyalty_review_clawback.sql; either one
// shipped without its migration would have been silent. So: every ledger type
// the code writes must be allowed by the constraint as the migration folder
// currently leaves it.
//
// Static (no database), so it runs in CI like any other test. The migration
// folder is the source of truth — fixing only the live DB would still leave a
// fresh project broken on replay.

const MIGRATIONS = join(process.cwd(), 'supabase', 'migrations');
const SRC = join(process.cwd(), 'src');

/** SQL comments would otherwise let prose about the old bug read as the bug. */
export function stripSqlComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * The types the constraint allows after every migration has been applied in
 * filename order. Later migrations drop and recreate the constraint, so only the
 * last definition counts — an earlier, longer list is history, not permission.
 */
export function allowedTypes(dir: string = MIGRATIONS): string[] {
  const re = /constraint\s+loyalty_points_type_check\s+check\s*\(\s*type\s+in\s*\(([^)]*)\)/gi;
  let last: string[] | null = null;
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    const sql = stripSqlComments(readFileSync(join(dir, file), 'utf8'));
    for (const m of sql.matchAll(re)) {
      last = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
    }
  }
  return last ?? [];
}

/** Ledger types written from application code, as `{ type: 'x' }` literals. */
export function writtenTypes(dir: string = SRC): { type: string; file: string }[] {
  const out: { type: string; file: string }[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!/\.tsx?$/.test(e.name) || e.name.includes('.test.')) continue;
      const src = readFileSync(p, 'utf8');
      // Only files that touch the ledger — `type:` is a common key elsewhere.
      if (!src.includes('loyalty_points')) continue;
      for (const m of src.matchAll(/\btype:\s*'([a-z_]+)'/g)) out.push({ type: m[1], file: p });
    }
  };
  walk(dir);
  return out;
}

describe('parsers', () => {
  // Fixtures first: a checker that matches nothing would sail through the real
  // assertion below while catching no bug at all.
  const fixture = (files: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), 'loyaltytypes-'));
    for (const [name, body] of Object.entries(files)) {
      const full = join(dir, name);
      mkdirSync(join(full, '..'), { recursive: true });
      writeFileSync(full, body);
    }
    return dir;
  };

  const constraint = (types: string[]) =>
    `alter table public.loyalty_points add constraint loyalty_points_type_check\n`
    + `  check (type in (${types.map(t => `'${t}'`).join(', ')}));`;

  it('reads the types out of a constraint', () => {
    expect(allowedTypes(fixture({ 'a.sql': constraint(['earn', 'redeem']) }))).toEqual(['earn', 'redeem']);
  });

  it('takes the LAST definition, since a later migration replaces the constraint', () => {
    const dir = fixture({
      '2026_01_a.sql': constraint(['earn', 'redeem', 'legacy']),
      '2026_02_b.sql': constraint(['earn', 'redeem']),
    });
    // 'legacy' was allowed once and is not allowed now.
    expect(allowedTypes(dir)).toEqual(['earn', 'redeem']);
  });

  it('ignores a commented-out constraint', () => {
    const dir = fixture({
      'a.sql': constraint(['earn']) + '\n-- ' + constraint(['ghost']).replace(/\n/g, ' '),
    });
    expect(allowedTypes(dir)).toEqual(['earn']);
  });

  it('picks up ledger writes and skips files that never touch the table', () => {
    const dir = fixture({
      'writes.ts': `sb.from('loyalty_points').upsert({ type: 'earn' })`,
      'unrelated.ts': `const x = { type: 'percent' }`,
    });
    expect(writtenTypes(dir)).toEqual([{ type: 'earn', file: join(dir, 'writes.ts') }]);
  });
});

describe('the real repo', () => {
  it('has a constraint to check against', () => {
    // If this ever comes back empty the assertion below is vacuous.
    expect(allowedTypes().length).toBeGreaterThan(0);
  });

  it('has ledger writes to check', () => {
    expect(writtenTypes().length).toBeGreaterThan(0);
  });

  it('never writes a ledger type the check constraint rejects', () => {
    const allowed = new Set(allowedTypes());
    const bad = writtenTypes().filter(w => !allowed.has(w.type));
    const detail = bad.map(b => `${b.type} (${b.file})`).join(', ');
    expect(bad, `written but not in loyalty_points_type_check — the row is rejected `
      + `and the failure is swallowed: ${detail}`).toEqual([]);
  });
});
