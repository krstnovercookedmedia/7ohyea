import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Clearing an optional field in the admin editors has to send `null`, never
// `undefined`.
//
// The bug, reported as "Badge text does not allow blank": the handler was
// `set('badge', v || undefined)`, and `JSON.stringify` omits undefined keys
// entirely. So emptying the box built a PATCH body with no `badge` key at all,
// Postgres left the column exactly as it was, and the editor closed as though it
// had saved. Nothing errored — the value simply came back on the next load.
//
// Three more fields had the same slip, and two of them mattered more than the
// badge: `compare_at` meant a sale price could never be removed once set, and
// `stock` meant a product with a quantity could never go back to untracked.
//
// This is a source check because the handlers live inside a 4700-line client
// component that cannot be imported. What it pins is the shape.

const ADMIN = readFileSync(path.join(process.cwd(), 'src', 'app', 'admin', 'page.tsx'), 'utf8');
/** Comments stripped — the explanation above is written into the file too. */
const CODE = ADMIN.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Fields whose empty state must reach the database as null. */
const CLEARABLE = ['badge', 'compare_at', 'cost', 'stock', 'gallery'];

describe('clearing an admin field actually clears it', () => {
  it('never sends undefined for a clearable field', () => {
    // The exact failure. `set('<field>', … undefined)` in any spelling.
    const bad: string[] = [];
    for (const field of CLEARABLE) {
      const re = new RegExp(`set\\('${field}',[^)]*undefined`, 'g');
      for (const m of CODE.matchAll(re)) bad.push(m[0]);
    }
    expect(bad, `these clear to undefined, which JSON.stringify drops:\n${bad.join('\n')}`).toEqual([]);
  });

  it('sends null for each of them', () => {
    // Guards the test above from passing because a handler was deleted or
    // renamed rather than fixed.
    //
    // ⚠️ REWRITTEN 2026-10-29, in the change that made it false. `cost` and
    // `stock` are numeric, and their handlers used to end `: Number(v)` — which
    // yields NaN for a stray character, and `JSON.stringify` turns NaN into
    // null, so they cleared the column when nothing asked them to. That is this
    // file's own bug in the opposite direction, and fixing it moved the literal
    // `null` out of the call site and into `numericFieldValue`.
    //
    // So this assertion pinned the MECHANISM (a `null` token in the handler)
    // rather than the PROPERTY (an empty box clears the column). The property
    // is unchanged and is now checked harder — `numericField.test.ts` asserts
    // the helper returns null for an empty or whitespace box, and that nothing
    // it ever returns serialises to a surprise null.
    const DELEGATED: Record<string, string> = { cost: 'numericFieldValue', stock: 'numericFieldValue' };
    for (const field of CLEARABLE) {
      const via = DELEGATED[field];
      const re = via
        ? new RegExp(`set\\('${field}', ${via}\\(v, editing\\.${field}\\)\\)`)
        : new RegExp(`set\\('${field}',[^)]*null`);
      expect(CODE, `no clearing handler found for ${field}`).toMatch(re);
    }
  });

  it('🔴 a numeric field never clears itself through NaN', () => {
    // The other half, and the reason the assertion above could be relaxed
    // safely. `Number(v)` on a free-text input is the spelling that produced a
    // literal `NaN` in the Stock box on 2026-10-29 and would have saved as
    // "unlimited stock" — so it is banned outright on these two, not merely
    // replaced. Everything else in the panel may still call Number().
    for (const field of ['cost', 'stock']) {
      const re = new RegExp(`set\\('${field}',[^)]*Number\\(v\\)`);
      expect(CODE, `${field} parses with Number(v); NaN serialises to null`).not.toMatch(re);
    }
  });

  it('types them so null is allowed', () => {
    // Without `| null` on the interface the fix does not typecheck, so this is
    // what stops it being "fixed" back to undefined to satisfy the compiler.
    const iface = CODE.slice(CODE.indexOf('interface DbProduct'), CODE.indexOf('interface DbPost'));
    for (const field of ['cost', 'compare_at', 'badge', 'stock']) {
      expect(iface, `DbProduct.${field} cannot hold null`).toMatch(new RegExp(`${field}\\?: [^;]*\\| null`));
    }
  });
});

describe('JSON.stringify is the reason', () => {
  it('drops undefined keys but keeps null ones', () => {
    // The whole bug in two lines. Worth pinning as an executable statement of
    // why the rule exists, since the rule looks arbitrary otherwise.
    expect(JSON.stringify({ id: 'x', badge: undefined })).toBe('{"id":"x"}');
    expect(JSON.stringify({ id: 'x', badge: null })).toBe('{"id":"x","badge":null}');
  });

  it('means a PATCH built from undefined carries no instruction to clear', () => {
    const body = JSON.parse(JSON.stringify({ id: 'p1', badge: undefined }));
    expect('badge' in body).toBe(false);      // Postgres is told nothing
    const fixed = JSON.parse(JSON.stringify({ id: 'p1', badge: null }));
    expect('badge' in fixed).toBe(true);      // Postgres is told to null it
    expect(fixed.badge).toBeNull();
  });
});
