import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  parseRevokes, incompleteRevokes, securityDefinerFunctions, stripComments, migrationFiles,
} from './rpcGrants';

// Guards the RPC grant rule that has now been broken three times. See
// src/lib/rpcGrants.ts for why `revoke ... from public` alone is not a lockdown.
//
// The first two blocks test the PARSER against fixtures, because a checker that
// silently matches nothing would pass the real-repo assertion below while
// catching no bug at all — the same failure mode as a test that cannot fail.
// The last block is the actual repo-wide assertion.

function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'rpcgrants-'));
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(dir, name), sql);
  return dir;
}

const SECDEF_FN = `
create or replace function public.danger(p text)
returns void language plpgsql security definer set search_path = public
as $$ begin null; end $$;
`;

describe('parser', () => {
  it('flags the incomplete pattern that caused the incident', () => {
    const dir = fixture({ 'a.sql': SECDEF_FN + 'revoke execute on function public.danger(text) from public;' });
    const bad = incompleteRevokes(dir);
    expect(bad).toHaveLength(1);
    expect(bad[0].target).toBe('public.danger(text)');
    expect(bad[0].roles).toEqual(['public']);
  });

  it('accepts the complete pattern on one statement', () => {
    const dir = fixture({
      'a.sql': SECDEF_FN + 'revoke execute on function public.danger(text) from public, anon, authenticated;',
    });
    expect(incompleteRevokes(dir)).toHaveLength(0);
  });

  it('accepts the complete pattern split across statements', () => {
    // 2026_08_lock_down_rpcs_v2.sql's shape: PUBLIC first, then the named roles.
    const dir = fixture({
      'a.sql': SECDEF_FN
        + 'revoke execute on function public.danger(text) from public;\n'
        + 'revoke execute on function public.danger(text) from anon, authenticated;',
    });
    // The PUBLIC-only statement is reported on its own terms...
    expect(incompleteRevokes(dir)).toHaveLength(1);
    // ...but both statements parse, which is what lets the repo test below pair them.
    expect(parseRevokes(dir)).toHaveLength(2);
  });

  it('catches a revoke naming anon but forgetting authenticated', () => {
    const dir = fixture({
      'a.sql': SECDEF_FN + 'revoke execute on function public.danger(text) from public, anon;',
    });
    expect(incompleteRevokes(dir)).toHaveLength(1);
  });

  it('is case- and whitespace-insensitive, and spans newlines', () => {
    const dir = fixture({
      'a.sql': SECDEF_FN + 'REVOKE   EXECUTE\n  ON FUNCTION\n  public.danger(text)\n  FROM   PUBLIC;',
    });
    expect(incompleteRevokes(dir)).toHaveLength(1);
  });

  it('ignores commented-out SQL', () => {
    const dir = fixture({
      'a.sql': SECDEF_FN + '-- revoke execute on function public.danger(text) from public;\n',
    });
    expect(parseRevokes(dir)).toHaveLength(0);
    expect(stripComments('a -- b\nc')).toBe('a \nc');
  });

  it('ignores the dynamic execute-format form', () => {
    const dir = fixture({
      'a.sql': `do $$ begin
        execute format('revoke execute on function %s from public', fn.sig);
      end $$;`,
    });
    expect(parseRevokes(dir)).toHaveLength(0);
  });

  it('detects security definer functions and skips security invoker ones', () => {
    const dir = fixture({
      'a.sql': SECDEF_FN,
      'b.sql': `create function public.safe_fn() returns void language plpgsql as $$ begin null; end $$;`,
    });
    expect(securityDefinerFunctions(dir)).toEqual(['danger']);
  });

  it('reads only .sql files', () => {
    const dir = fixture({ 'a.sql': SECDEF_FN, 'notes.md': 'revoke execute on function x from public;' });
    expect(migrationFiles(dir)).toEqual(['a.sql']);
  });
});

describe('the real migration folder', () => {
  it('has security definer functions to protect', () => {
    // If this ever hits zero the assertion below becomes vacuous.
    const fns = securityDefinerFunctions();
    expect(fns.length).toBeGreaterThan(0);
  });

  it('never leaves a PUBLIC revoke unpaired with anon + authenticated', () => {
    // For every function that a migration revokes from PUBLIC, some migration
    // must also revoke it from anon and authenticated. Checking across files is
    // deliberate: 2026_07_security_harden_rpc_execute.sql legitimately fixes up
    // functions created in an earlier migration.
    const all = parseRevokes();
    const rolesByTarget = new Map<string, Set<string>>();
    for (const r of all) {
      const key = r.target.replace(/\s+/g, '').toLowerCase();
      const set = rolesByTarget.get(key) ?? new Set<string>();
      r.roles.forEach(role => set.add(role));
      rolesByTarget.set(key, set);
    }

    const unpaired = [...rolesByTarget.entries()]
      .filter(([, roles]) => roles.has('public') && (!roles.has('anon') || !roles.has('authenticated')))
      .map(([target]) => target);

    expect(unpaired, `revoked from PUBLIC only — still callable with the anon key: ${unpaired.join(', ')}`)
      .toEqual([]);
  });
});
