import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { numericFieldValue } from './numericField';

/**
 * Comments are stripped before every source assertion. This module's own prose
 * quotes `NaN`, `Number(v)` and the old `v === '' ? null : Number(v)` spelling
 * it exists to end, so a raw-source check passes against a mutant that pasted
 * the bug back and left the paragraph explaining it. `noComments()` for the
 * ninth time in this repo.
 */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const admin = () => noComments(readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8'));

describe('numericFieldValue', () => {
  it('stores a number that parses', () => {
    expect(numericFieldValue('1000', null)).toBe(1000);
    expect(numericFieldValue('2.50', null)).toBe(2.5);
    expect(numericFieldValue('0', 99)).toBe(0);
  });

  it('🔴 an empty box clears to null, which is how these fields are cleared', () => {
    // The clearable-field rule: null, never undefined, or JSON.stringify omits
    // the key and the row keeps its old value.
    expect(numericFieldValue('', 50)).toBe(null);
  });

  it('🔴 a box holding only spaces clears too, and does NOT read as zero', () => {
    // The old code tested `v === ''`, so a space survived into `Number(' ')`,
    // which is 0 — a product silently marked OUT of stock rather than
    // untracked. Opposite meaning, same keystroke.
    expect(numericFieldValue('   ', 50)).toBe(null);
  });

  it('🔴 junk keeps what was there and NEVER yields NaN', () => {
    // The reported bug: `NaN` rendered in the Stock box, which then saves as
    // null — unlimited stock — because JSON.stringify has no NaN.
    for (const junk of ['abc', '100 g', '1,000', '-', 'g', '12x']) {
      const out = numericFieldValue(junk, 50);
      expect(out).toBe(50);
      expect(Number.isNaN(out)).toBe(false);
    }
  });

  it('junk on an empty field stays null rather than becoming NaN', () => {
    expect(numericFieldValue('abc', null)).toBe(null);
    expect(numericFieldValue('abc', undefined)).toBe(null);
  });

  it('🔴 refuses Infinity, which a bare !isNaN would accept', () => {
    // `isNaN('Infinity')` is false, so a bare NaN test lets it through — and it
    // serialises to null through JSON.stringify exactly as NaN does, i.e. the
    // same silent clear this module exists to prevent.
    expect(numericFieldValue('Infinity', 50)).toBe(50);
    expect(numericFieldValue('-Infinity', 50)).toBe(50);
  });

  it('never returns a value that JSON.stringify turns into null', () => {
    // The property that actually matters, stated directly: whatever comes out
    // of here must survive the serializer as itself.
    for (const raw of ['abc', '', '  ', 'Infinity', '5', '0', '1.5']) {
      const out = numericFieldValue(raw, 7);
      const round = JSON.parse(JSON.stringify({ v: out })).v;
      expect(round).toBe(out);
    }
  });

  it('is import-free — /admin is a client component', () => {
    const src = readFileSync(new URL('./numericField.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/^\s*import\s/m);
  });
});

describe('the admin fields that are counted, not typed as text', () => {
  /**
   * ⚠️ Sliced to each field's own JSX element, not searched over the whole
   * 7,600-line panel: `Number(v)` appears in other sections, so a whole-file
   * check would pass against the mutant it exists to catch. Anchored on the
   * label, which is the one string unique to each field.
   */
  function fieldBlock(label: string): string {
    const src = admin();
    const at = src.indexOf(label);
    expect(at, `field labelled ${label} not found`).toBeGreaterThan(-1);
    const end = src.indexOf('/>', at);
    expect(end, `no element end after ${label}`).toBeGreaterThan(at);
    const block = src.slice(at, end);
    // Self-check: a window that silently ran to the end of the file would make
    // every assertion below pass against anything.
    expect(block.length).toBeLessThan(600);
    return block;
  }

  for (const [field, label] of [['stock', 'Stock qty (blank = unlimited)'], ['cost', 'Cost — your cost (for profit)']] as const) {
    it(`🔴 ${field} goes through numericFieldValue, so a stray character cannot store null`, () => {
      const block = fieldBlock(label);
      expect(block).toMatch(new RegExp(`set\\('${field}', numericFieldValue\\(v, editing\\.${field}\\)\\)`));
      // The exact spelling that produced the reported NaN.
      expect(block).not.toMatch(new RegExp(`set\\('${field}',[^)]*Number\\(v\\)`));
    });

    it(`${field} asks for a numeric keypad — the NaN was typed on a phone`, () => {
      expect(fieldBlock(label)).toMatch(/inputMode="decimal"/);
    });
  }

  it('Field passes inputMode through to the real input', () => {
    // A prop accepted and ignored is this repo's recorded worst survivor: every
    // call site would read correctly while no keypad ever changed.
    const src = admin();
    const at = src.indexOf('function Field({');
    expect(at).toBeGreaterThan(-1);
    // ⚠️ Anchored on CODE, not on the `// ── Sections` banner that follows it:
    // comments are stripped above, so that indexOf answers -1 and `slice(at,
    // -1)` silently runs to the end of a 7,600-line file. Caught on this
    // assertion's first run — "slice to the boundary you mean, and check you
    // found it" for the fourth time in this repo.
    const end = src.indexOf('const CARRIERS', at);
    expect(end).toBeGreaterThan(at);
    const block = src.slice(at, end);
    expect(block.length).toBeLessThan(2000);
    expect(block).toMatch(/inputMode\?: 'decimal'/);
    // ⚠️ NOT `<input[^>]*inputMode=`: the attribute list contains
    // `onChange={e => onChange(...)}`, and the `>` of that arrow ends the
    // negated class, so the obvious spelling fails against correct code.
    expect(block).toMatch(/<input[\s\S]{0,200}?inputMode=\{inputMode\}/);
  });
});
