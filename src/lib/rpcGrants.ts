import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Static audit of the migration folder's RPC grants.
//
// Background: `revoke execute on function f from public` does NOT lock a function
// down on Supabase. Supabase sets default privileges that grant anon and
// authenticated EXPLICITLY at creation time, so a new function carries per-role
// ACL entries on top of the PUBLIC default. Revoking PUBLIC clears the `=X/`
// entry and leaves `anon=X/` in place. Both halves are required.
//
// That mistake shipped three times (stock reservation, error log, admin rate
// limiting) because each migration copied the incomplete incantation from the
// last one. Fixing the live database is not enough: the migration folder is the
// source of truth, and replaying it onto a fresh project — new staging
// environment, disaster restore — would recreate the hole. So this checks the
// FILES, not the database, which also means it needs no credentials and runs in
// CI like any other test.

const MIGRATIONS_DIR = join(process.cwd(), 'supabase', 'migrations');

/** A `revoke execute on function <sig> from <roles>` statement. */
export interface RevokeStatement {
  file: string;
  /** Function signature as written, e.g. `public.reserve_stock(jsonb)`. */
  target: string;
  /** Lower-cased role names named in the FROM clause. */
  roles: string[];
}

export function migrationFiles(dir = MIGRATIONS_DIR): string[] {
  return readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
}

/** Strip `--` line comments so commented-out SQL never counts as real. */
export function stripComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, '');
}

/**
 * Find every explicit `revoke execute on function` statement.
 *
 * Deliberately ignores the dynamic `execute format('revoke ...')` inside
 * 2026_08_lock_down_rpcs_v2.sql's DO block — that migration is the sweeping fix
 * and is validated by its own trailing assertion, not by this parser.
 */
export function parseRevokes(dir = MIGRATIONS_DIR): RevokeStatement[] {
  const out: RevokeStatement[] = [];
  for (const file of migrationFiles(dir)) {
    const sql = stripComments(readFileSync(join(dir, file), 'utf8'));
    // No `s` flag: the pattern uses [^;] rather than `.`, so it already spans
    // newlines, and dotAll needs an es2018 tsc target this project doesn't set.
    const re = /revoke\s+execute\s+on\s+function\s+([^;]*?)\s+from\s+([^;]+);/gi;
    for (const m of sql.matchAll(re)) {
      const target = m[1].trim();
      // Skip the dynamic form; it has no literal signature to audit.
      if (target.includes('%s') || target.includes('format(')) continue;
      const roles = m[2].split(',').map(r => r.trim().toLowerCase()).filter(Boolean);
      out.push({ file, target, roles });
    }
  }
  return out;
}

/**
 * Revokes that name `public` without also naming `anon` and `authenticated`.
 *
 * This is the exact shape of the bug: it reads as a lockdown, passes review, and
 * leaves the function callable with the anon key that ships in the browser
 * bundle.
 */
export function incompleteRevokes(dir = MIGRATIONS_DIR): RevokeStatement[] {
  return parseRevokes(dir).filter(r => {
    if (!r.roles.includes('public')) return false;
    return !r.roles.includes('anon') || !r.roles.includes('authenticated');
  });
}

/** Function names created as `security definer` anywhere in the migrations. */
export function securityDefinerFunctions(dir = MIGRATIONS_DIR): string[] {
  const names = new Set<string>();
  for (const file of migrationFiles(dir)) {
    const sql = stripComments(readFileSync(join(dir, file), 'utf8'));
    // Match a create-function through to its body delimiter, then require
    // `security definer` in the header that precedes it.
    const re = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?(\w+)\s*\(([\s\S]*?)\)([\s\S]*?)\bas\s+\$\$/gi;
    for (const m of sql.matchAll(re)) {
      if (/security\s+definer/i.test(m[3])) names.add(m[1]);
    }
  }
  return [...names].sort();
}
