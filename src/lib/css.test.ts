import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const reset = readFileSync(new URL('../app/reset.css', import.meta.url), 'utf8');
const globals = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

// The base reset used to arrive via `@import "tailwindcss"`, which put it in
// `@layer base`. Everything in globals.css is unlayered, and unlayered CSS beats
// any layer regardless of specificity — so the reset always lost to the site's
// own rules. That's load-bearing: `ol, ul { list-style: none }` and
// `button { font: inherit }` are meant to be starting points, not winners.
//
// Un-layering the reset would flip that silently. Nothing would error; single
// selectors across the whole site would just start losing to it.

describe('the base reset', () => {
  it('is imported by globals.css before anything else', () => {
    expect(globals.split('\n')[0].trim()).toBe('@import "./reset.css";');
  });

  it('stays inside @layer base', () => {
    expect(reset).toMatch(/@layer\s+base\s*\{/);
  });

  it('declares nothing outside that layer', () => {
    // Strip comments, then the whole @layer block, and check what's left is
    // only whitespace — a rule that escaped the layer is the failure mode.
    const stripped = reset.replace(/\/\*[\s\S]*?\*\//g, '');
    const start = stripped.indexOf('@layer base');
    let depth = 0, i = stripped.indexOf('{', start);
    const from = i;
    for (; i < stripped.length; i++) {
      if (stripped[i] === '{') depth++;
      else if (stripped[i] === '}' && --depth === 0) break;
    }
    const outside = stripped.slice(0, start) + stripped.slice(i + 1);
    expect(from).toBeGreaterThan(-1);
    expect(outside.trim()).toBe('');
  });

  it('keeps the rules the layout actually leans on', () => {
    // Not exhaustive — a spot-check of the ones whose absence would be visible
    // on every page: links would turn browser-blue and underlined, images would
    // go inline and gain descender gaps, buttons would revert to system chrome,
    // and every list would sprout bullets.
    expect(reset).toMatch(/\ba\s*\{[^}]*color:\s*inherit/);
    expect(reset).toMatch(/text-decoration:\s*inherit/);
    expect(reset).toMatch(/list-style:\s*none/);
    expect(reset).toMatch(/font:\s*inherit/);
    expect(reset).toMatch(/display:\s*block/);
    expect(reset).toMatch(/box-sizing:\s*border-box/);
  });
});

describe('Tailwind stays gone', () => {
  it('is not imported by any stylesheet', () => {
    // It contributed no utility class the site used — only this reset, plus
    // rules generated from string literals that were never class names.
    // Comments are stripped first: reset.css explains where it came from, and
    // the prose naming the old import must not read as the import itself.
    const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [name, css] of [['globals.css', globals], ['reset.css', reset]] as const) {
      expect(code(css), name).not.toMatch(/@import\s+["']tailwindcss/);
      expect(code(css), name).not.toMatch(/@apply\b/);
      expect(code(css), name).not.toMatch(/@tailwind\b/);
    }
  });

  it('is not a dependency', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(deps).filter(d => d.includes('tailwind'))).toEqual([]);
  });
});
