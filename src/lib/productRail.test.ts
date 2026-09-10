import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { railVars, RAIL_COLUMNS } from './productRail';

const read = (...p: string[]) => readFileSync(join(__dirname, '..', ...p), 'utf8');
/** Comments first — this file's own prose names the bug it guards against. */
const strip = (s: string) =>
  s.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

const CSS = read('app', 'globals.css');
const HOME = strip(read('app', 'page.tsx'));
const CITY = strip(read('app', 'cities', '[city]', 'page.tsx'));
const PRODUCT = strip(read('app', 'product', '[id]', 'page.tsx'));

describe('railVars', () => {
  it('clamps to the column count', () => {
    // A fifth card would ask for a fifth track and push the row past its
    // container — the opposite failure to the one being fixed, and it would
    // show as a horizontal scroll rather than as empty space.
    expect(railVars(9)).toEqual({ '--rail-n': '4' });
    expect(railVars(9, RAIL_COLUMNS.three)).toEqual({ '--rail-n': '3' });
  });

  it('never emits 0, which would invalidate the whole template', () => {
    // `repeat(0, …)` is invalid, and an invalid grid-template-columns is
    // DROPPED — the row would silently become one full-width column.
    expect(railVars(0)).toEqual({ '--rail-n': '1' });
    expect(railVars(-3)).toEqual({ '--rail-n': '1' });
    expect(railVars(NaN)).toEqual({ '--rail-n': '1' });
  });

  it('passes counts through, as integers', () => {
    expect(railVars(1)).toEqual({ '--rail-n': '1' });
    expect(railVars(2)).toEqual({ '--rail-n': '2' });
    expect(railVars(3)).toEqual({ '--rail-n': '3' });
  });

  it('🔴 emits exactly `--rail-n`', () => {
    // A typo in the property name fails SILENTLY: the CSS falls back with
    // `var(--rail-n, var(--rail-cols))` to a full row, which is precisely the
    // bug. Nothing else in the stack would notice.
    expect(Object.keys(railVars(2))).toEqual(['--rail-n']);
  });
});

describe('the .product-rail CSS', () => {
  const rule = (sel: string) => {
    const at = CSS.indexOf(sel);
    expect(at, `${sel} not found`).toBeGreaterThan(-1);
    return CSS.slice(at, CSS.indexOf('}', at));
  };
  const four = rule('.grid-4col.product-rail {');
  const three = rule('.grid-3col-related.product-rail {');

  it('caps the row and centres it', () => {
    // The CAP is the fix; centring alone would leave two cards blown up to
    // half the page each, with a square product photo to match.
    for (const r of [four, three]) {
      expect(r).toMatch(/max-width: calc\(/);
      expect(r).toMatch(/margin-inline: auto/);
      expect(r).toMatch(/grid-template-columns: repeat\(var\(--rail-n/);
    }
  });

  it('🔴 each rail declares the column count its own grid uses', () => {
    // Wrong here and the cap is computed against the wrong track width: the
    // row is capped to something that is not a whole number of cards, so it
    // looks *almost* right and is off by a fraction of a card at every width.
    expect(four).toMatch(/--rail-cols: 4/);
    expect(three).toMatch(/--rail-cols: 3/);
  });

  it('🔴 the rail gap matches the grid it modifies', () => {
    // The cap is `n tracks + (n-1) gaps`. A gap here that disagrees with the
    // grid's real one puts the row a few pixels off centre — invisible, and
    // it grows with the item count.
    const gapOf = (sel: string) => CSS.slice(CSS.indexOf(sel), CSS.indexOf('}', CSS.indexOf(sel)))
      .match(/gap:\s*(\d+)px/)?.[1];
    expect(gapOf('.grid-4col          {')).toBe(four.match(/--rail-gap:\s*(\d+)px/)?.[1]);
    expect(gapOf('.grid-3col-related  {')).toBe(three.match(/--rail-gap:\s*(\d+)px/)?.[1]);
  });

  it('🔴 applies only where the grid is actually full-width', () => {
    // `.grid-4col` drops to two columns at 1024px and `.grid-3col-related` at
    // 768px. Below those the cap would HALVE a row that is already correct, so
    // each sits in a min-width query matching its own breakpoint — and they
    // are different numbers, which is why this cannot be one block.
    const before = (sel: string) => CSS.slice(0, CSS.indexOf(sel));
    expect(before('.grid-4col.product-rail {').lastIndexOf('@media (min-width: 1025px)'))
      .toBeGreaterThan(before('.grid-4col.product-rail {').lastIndexOf('@media (max-width'));
    expect(before('.grid-3col-related.product-rail {').lastIndexOf('@media (min-width: 769px)'))
      .toBeGreaterThan(before('.grid-3col-related.product-rail {').lastIndexOf('@media (max-width'));
  });

  it('wins over the base grid it modifies', () => {
    // Same specificity would be decided by source order, and `.product-rail`
    // is the two-class selector — but the base rules must still come first or
    // a future single-class override would silently outrank it.
    expect(CSS.indexOf('.grid-4col          {')).toBeLessThan(CSS.indexOf('.grid-4col.product-rail'));
    expect(CSS.indexOf('.grid-3col-related  {')).toBeLessThan(CSS.indexOf('.grid-3col-related.product-rail'));
  });
});

describe('every rail passes its count', () => {
  const FILES: [string, string][] = [['page.tsx', HOME], ['cities', CITY], ['product', PRODUCT]];

  it('🔴 no .product-rail element renders without railVars', () => {
    // The class alone does nothing useful: `var(--rail-n, var(--rail-cols))`
    // falls back to a full row, so a rail that forgets the style prop looks
    // exactly like the bug and passes every other check.
    for (const [name, src] of FILES) {
      for (const m of src.matchAll(/className="[^"]*product-rail[^"]*"[^>]*/g)) {
        expect(m[0], `${name}: a product-rail without railVars`).toMatch(/style=\{railVars\(/);
      }
    }
  });

  it('🔴 the three-column rail passes the three-column count', () => {
    // `railVars(n)` defaults to four. On `.grid-3col-related` that lets
    // --rail-n reach 4, which asks for a FOURTH track in a three-column
    // arithmetic — the row then overflows its container instead of centring.
    const at = PRODUCT.indexOf('grid-3col-related product-rail');
    expect(at, 'related rail not found').toBeGreaterThan(-1);
    expect(PRODUCT.slice(at, PRODUCT.indexOf('>', at))).toContain('RAIL_COLUMNS.three');
  });

  it('covers all four rails', () => {
    // Top Picks, the city rail, Pairs well with, Recently viewed. Recently
    // viewed is the one that was wrong most often — a browsing history is one
    // or two products far more than it is four.
    const total = FILES.reduce((n, [, src]) => n + [...src.matchAll(/product-rail/g)].length, 0);
    expect(total).toBe(4);
  });
});
