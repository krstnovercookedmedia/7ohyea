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

describe('no comment swallows the rules after it', () => {
  // 🔴 A comment left unterminated does not fail a build and does not look
  // broken: the parser runs on to the NEXT comment's `*/` and silently drops
  // every rule in between. It cost an afternoon here — four rules of the
  // newsletter panel's mobile layout vanished while the two rules after them
  // applied, so the panel rendered half in its phone layout and half in its
  // desktop one, with valid-looking CSS in the file.
  //
  // Counting `/*` against `*/` would NOT have caught it — the totals stayed
  // balanced, which is exactly why the file still parsed. What gives it away is
  // a `/*` appearing while already inside a comment: that opener can only be
  // the next comment's, reached because this one never closed.
  const files = [['globals.css', globals], ['reset.css', reset]] as const;

  for (const [name, css] of files) {
    it(`${name} closes every comment it opens`, () => {
      let i = 0, open = -1, line = 1;
      while (i < css.length) {
        if (css[i] === '\n') line++;
        if (open < 0 && css.startsWith('/*', i)) { open = line; i += 2; continue; }
        if (open >= 0 && css.startsWith('*/', i)) { open = -1; i += 2; continue; }
        // `/*` while already open: the comment that started at `open` is the
        // one at fault, and everything from there to here has been eaten.
        if (open >= 0 && css.startsWith('/*', i)) {
          throw new Error(`${name}: comment opened on line ${open} never closes — the rules after it are being swallowed (second "/*" found on line ${line})`);
        }
        i++;
      }
      expect(open, `${name}: comment opened on line ${open} runs to end of file`).toBe(-1);
    });
  }
});

describe('the newsletter panel', () => {
  // Andrew, 2026-09-07: "any way we can wrap this image better maybe behind
  // text or something". On a phone the photo overlaps the copy instead of
  // stacking under it, which only works if all of it holds together.
  const mobile = (() => {
    const at = globals.indexOf('.grid-2col-newsletter { grid-template-columns: 1fr;');
    // To the end of the media block, so a rule moved further down it is still
    // read — the whole point is that these values are checked against each
    // other, and a slice that stops short would pass by finding neither.
    return at < 0 ? '' : globals.slice(at, globals.indexOf('\n}\n', at));
  })();

  it('puts the copy and the photo in the same grid cell on a phone', () => {
    // Either half alone is a working-looking layout that is wrong: without the
    // placement they stack as two rows again (the join Andrew was pointing at),
    // and without the single column the photo is a 26px slice down the side.
    expect(mobile).toMatch(/grid-template-columns: 1fr/);
    expect(mobile).toMatch(/> \.nl-copy,\s*\n\s*\.grid-2col-newsletter > \.nl-photo \{ grid-column: 1; grid-row: 1; \}/);
  });

  it('reserves less bottom padding than the photo is tall', () => {
    // The reveal is (photo height − padding-bottom). Equal, and the text sits
    // on the clear part of the picture at ~2.7:1; larger, and there is no
    // photograph on screen at all.
    const pad = Number(mobile.match(/\.nl-copy\s+\{ padding: \d+px \d+px (\d+)px; \}/)?.[1]);
    const photo = Number(mobile.match(/\.nl-photo \{ align-self: end; height: (\d+)px; \}/)?.[1]);
    expect(pad).toBeGreaterThan(0);
    expect(photo).toBeGreaterThan(pad);
    // The scrim must still be near-opaque where the last line falls.
    const stop = Number(mobile.match(/rgba\(223,65,63,\.97\) (\d+)%/)?.[1]);
    expect(stop).toBeGreaterThan(Math.round(((photo - pad) / photo) * 100));
  });

  it('keeps the copy padding in CSS, not inline on the component', () => {
    // An inline style outranks a media query, so padding written in the JSX
    // could not be brought down for a phone — the mistake this file's own
    // .buy-row note records.
    const tsx = readFileSync(new URL('../components/NewsletterSignup.tsx', import.meta.url), 'utf8');
    expect(tsx).toMatch(/className="nl-copy"/);
    expect(tsx).not.toMatch(/style=\{\{ padding: '48px/);
  });
});

describe('fields inside a red panel', () => {
  // 🔴 "Email box still kind of faded red on PC, gotta be darker" — the client,
  // twice now (the cart's promo box was the first). A white alpha over
  // var(--forest) composites to #e25c5b, a pale pink that reads as a faded
  // version of the panel it sits on. --forest-well darkens instead, which also
  // takes white from ~3.5:1 on the pink to 6.4:1.
  const wells = [
    ['src/components/NewsletterSignup.tsx', 'the home page / shop email box'],
    ['src/components/BlogIndex.tsx', "the blog index's copy of it"],
    ['src/app/cities/[city]/page.tsx', 'the "also serving" city pills'],
  ] as const;

  it('declares the well as a dark alpha, not a fifth red', () => {
    // Black rather than a red hex so it stays derived from whatever the panel
    // is — and so brand.test.ts does not have a new red literal to fail on.
    expect(globals).toMatch(/--forest-well:\s*rgba\(0,\s*0,\s*0,/);
    expect(globals).toMatch(/--forest-well-line:\s*rgba\(255,\s*255,\s*255,/);
  });

  for (const [file, what] of wells) {
    it(`uses it for ${what}`, () => {
      const src = readFileSync(new URL('../../' + file, import.meta.url), 'utf8')
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
      expect(src, file).toMatch(/background: 'var\(--forest-well\)'/);
      // The pale fill must be gone, not merely overridden further down.
      expect(src, file).not.toMatch(/background: 'rgba\(255,255,255,\.1[0-9]\)'/);
    });
  }

  it('styles the placeholder in CSS, where an inline style cannot reach', () => {
    // Left to the UA it is a grey picked for a light field, which on the
    // darkened well reads as muddy rather than as prompt text.
    expect(globals).toMatch(/\.field-on-red::placeholder/);
    for (const [file] of wells.slice(0, 2)) {
      expect(readFileSync(new URL('../../' + file, import.meta.url), 'utf8'), file)
        .toMatch(/className="field-on-red"/);
    }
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
