import { describe, it, expect } from 'vitest';
import { readFileSync, statSync } from 'node:fs';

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

describe('the hero dispatch panel', () => {
  const countdown = readFileSync(new URL('../components/ShippingCountdown.tsx', import.meta.url), 'utf8');
  const mobile = (() => {
    const at = globals.indexOf('@media (max-width: 768px)');
    return at < 0 ? '' : globals.slice(at);
  })();

  it('🔴 keeps its background in CSS, never inline', () => {
    // An inline style outranks a media query, so while `background` lived on the
    // component the phone breakpoint could not put a photo behind it at all.
    // Same trap as .nl-copy above, .buy-row and the pack tiles below — and the
    // component's own comment had already been bitten by it once, over padding.
    expect(globals).toMatch(/\.ship-countdown\s+\{[^}]*background: rgba\(255, 255, 255, \.045\)/);
    // ⚠️ LAST occurrence, not the first. `className="ship-countdown"` appears
    // twice: the pre-mount placeholder comes first and legitimately carries an
    // inline `minHeight`. Anchoring on the first one measured the placeholder
    // and waved a background straight back onto the real panel — this assertion
    // passed against that exact mutation until it was anchored properly.
    const at = countdown.lastIndexOf('className="ship-countdown"');
    const box = countdown.slice(at, countdown.indexOf('>', at) + 1);
    expect(box).not.toMatch(/background/);
    expect(box).not.toMatch(/maxWidth/);
    expect(box).not.toMatch(/border/);
    // The placeholder is the one allowed an inline style, and only for height.
    expect(countdown).toMatch(/className="ship-countdown" style=\{\{ minHeight: 118 \}\}/);
  });

  it('🔴 faded photo on the phone only, with a scrim over it', () => {
    // Client, 2026-09-09: "a very faded nature image in the background… that
    // still shows the text clearly". Phone only — on desktop the hero
    // photograph already bleeds through behind everything.
    expect(mobile).toMatch(/\.ship-countdown\s+\{[\s\S]{0,400}url\('\/photos\/timer-bc-dark\.webp'\)/);
    // The scrim must be ABOVE the photo. First background layer is topmost, so
    // the gradient has to come first — reversed, the photo covers the scrim and
    // every contrast figure below is void.
    const rule = mobile.slice(mobile.indexOf('.ship-countdown      {'));
    const bg = rule.slice(rule.indexOf('background:'), rule.indexOf('}'));
    expect(bg.indexOf('linear-gradient')).toBeLessThan(bg.indexOf('url('));
    // Desktop must NOT get it: the base rule stays a flat tint.
    const base = globals.slice(0, globals.indexOf('@media (max-width: 768px)'));
    expect(base).not.toMatch(/\.ship-countdown[\s\S]{0,300}timer-bc-dark/);
  });

  it('🔴 the asset stays baked dark, so the text keeps its contrast', async () => {
    // Measured off the rendered pixels by scratchpad/verify-timer.js: worst
    // white-on-background 6.16:1 at .24/.32/.40 on the sunset crop (8.28:1 on
    // the mountain one it replaced), and on that crop never below 5.89:1 even
    // with NO scrim, because the darkening is in the file rather than the CSS.
    // That headroom is the whole reason this is not the newsletter panel, where
    // a wash thin enough to show the photo measured ~2.7:1.
    // A brighter asset would void every one of those numbers.
    const png = new URL('../../public/photos/timer-bc-dark.webp', import.meta.url);
    expect(statSync(png).size).toBeGreaterThan(2000);
    expect(statSync(png).size).toBeLessThan(40_000);
    // 🔴 File SIZE says nothing about brightness, and that gap was real: the
    // crop was swapped on 2026-09-09 for a lighter one 6 KB LARGER than the
    // original, so the range above would have accepted the undarkened
    // photograph just as happily. Assert the property the comment claims —
    // mean relative luminance. This crop bakes to 0.317; the same crop with no
    // wash on it is 0.633, so the ceiling separates the two with room for a
    // future swap rather than pinning today's number.
    const { data, info } = await (await import('sharp'))
      .default(readFileSync(png)).raw().toBuffer({ resolveWithObject: true });
    let total = 0, n = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      total += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      n++;
    }
    const meanLum = total / n / 255;
    expect(meanLum, 'timer photo is no longer baked dark').toBeLessThan(0.42);
    // The scrim must stay light enough to actually show the photograph — the
    // first attempt was .74/.82/.88, which measured 15.7:1 and hid it entirely.
    const top = Number(mobile.match(/rgba\(10, 10, 12, \.(\d\d)\) 0%/)?.[1]);
    expect(top).toBeGreaterThan(0);
    expect(top, 'scrim so heavy the photo is invisible again').toBeLessThan(50);
  });

  it('🔴 the red header line sits on an OPAQUE strip on the phone', () => {
    // Client, 2026-09-10: "put a strip of gray background behind the red text
    // at the top so it stands out a little more, or like a shadow behind text".
    //
    // 🔴 Opaque, and that is the whole assertion. Measured with
    // scratchpad/timer-head-candidates.js at 390px, red #df413f against the
    // real pixels under the line: bare 1.48:1 · a text-shadow 1.48:1 (it
    // separates glyph EDGES and cannot move the ratio under the strokes) ·
    // 58% 2.99 · 72% 3.48 · 82% 3.84 · 90% 4.15 · black at 100% 4.42 ·
    // --forest-darker 4.53. Only the last clears the 4.5:1 AA floor, because
    // this red carries a relative luminance of 0.198 and needs a ground at
    // roughly rgb(17,17,17) to reach it — which over a photograph means fully
    // opaque, not a wash. A translucent strip looks like the same fix and
    // silently is not one.
    const rule = mobile.slice(mobile.indexOf('.ship-countdown-head {'));
    const body = rule.slice(0, rule.indexOf('}'));
    expect(body).toMatch(/background: var\(--forest-darker\)/);
    // 🔴 Neutral, never a red tint: tinting the ground toward the text is what
    // would take the contrast straight back out.
    expect(body).not.toMatch(/--forest\)|--forest-tint|rgba\(\s*\d{2,3}\s*,\s*[0-6]\d\s*,/);
    // Full-bleed, and the negative margin has to match the panel's own padding
    // or the strip either floats inside it or hangs past the border.
    const panel = mobile.slice(mobile.indexOf('.ship-countdown      {'));
    const pad = panel.slice(0, panel.indexOf('}')).match(/padding: (\d+)px (\d+)px/);
    expect(pad, 'phone panel padding not found').toBeTruthy();
    expect(body).toContain(`margin: -${pad![1]}px -${pad![2]}px`);
  });

  it('🔴 the header row keeps its layout in CSS, never inline', () => {
    // The strip above is a media query, and an inline style outranks one — so
    // while this row's flex/gap/margin lived in the JSX the phone could not
    // draw anything behind it. Same trap as the panel's own background, and as
    // .buy-row, .nl-copy and the pack tiles.
    expect(globals).toMatch(/\.ship-countdown-head\s+\{[^}]*display: flex/);
    expect(globals).toMatch(/\.ship-countdown-label \{[^}]*font-size: 15px/);
    const at = countdown.indexOf('className="ship-countdown-head"');
    expect(at, 'header row is not on its class').toBeGreaterThan(-1);
    const row = countdown.slice(at, countdown.indexOf('</div>', at));
    for (const prop of ['display:', 'gap:', 'marginBottom', 'fontSize', 'letterSpacing']) {
      expect(row, `${prop} is inline and unreachable from the breakpoint`).not.toContain(prop);
    }
    // ⚠️ The two reds MAY stay inline: they come from brand.ts, and using
    // `--forest` in the stylesheet instead would merge RED_ON_DARK into the
    // light-ground red that brand.ts deliberately keeps separable.
    expect(row).toContain('RED_ON_DARK');
  });
});

describe('the pack size tiles', () => {
  const product = readFileSync(new URL('../app/product/[id]/page.tsx', import.meta.url), 'utf8');

  it('🔴 sizes live in CSS, so the desktop can differ from the phone', () => {
    // Client, 2026-09-09: "pack size buttons on pc need to be larger to be
    // easier to read." They could not be: every size was an inline style, which
    // outranks a media query. Same trap as .ship-countdown and .nl-copy.
    expect(globals).toMatch(/\.pack-grid\s+\{[^}]*minmax\(76px, 1fr\)/);
    expect(globals).toMatch(/@media \(min-width: 769px\)[\s\S]{0,600}\.pack-grid\s+\{[^}]*minmax\(98px, 1fr\)/);
    // ⚠️ Scoped to the tile's own markup, from the button to its close tag —
    // not a fixed character budget from the grid. A 1200-char window stopped
    // short of the last two lines of the tile and passed against a `fontSize`
    // put back on one of them.
    const from = product.indexOf('className="pack-tier"');
    const tile = product.slice(from, product.indexOf('</button>', from));
    expect(from).toBeGreaterThan(-1);
    // Only state-dependent colour may stay inline on a tile.
    expect(tile).not.toMatch(/fontSize/);
    expect(tile).not.toMatch(/padding/);
    expect(tile).not.toMatch(/whiteSpace/);
    // …and every line of the tile must be wearing one of the classes.
    for (const c of ['pack-tier-qty', 'pack-tier-total', 'pack-tier-was', 'pack-tier-ea']) {
      expect(tile, `${c} missing from the tile`).toContain(c);
    }
  });

  it('🔴 the PHONE base is untouched at the measured values', () => {
    // Nine tiers at 76px fit a 390px phone in three rows with nothing clipped,
    // and that was measured. Only the >=769px block grows. Raising the phone
    // track would overflow, silently: the tile text is `nowrap`.
    expect(globals).toMatch(/\.pack-tier-qty\s+\{ font-size: 11\.5px/);
    expect(globals).toMatch(/\.pack-tier-total \{ font-size: 14\.5px/);
    expect(globals).toMatch(/\.pack-tier\s+\{[^}]*padding: 11px 4px 8px/);
  });

  it('desktop is actually bigger, not just different', () => {
    // ⚠️ Anchored to the media query that follows the BASE pack rules, not the
    // first `min-width: 769px` in the file — there is an earlier one (it zeroes
    // --bottom-nav-h on desktop), and slicing from that swept in the base
    // `.pack-tier-qty` and read the phone's 11.5px as the desktop size.
    const desk = globals.slice(
      globals.indexOf('@media (min-width: 769px)', globals.indexOf('.pack-tier-ea')));
    const size = (cls: string) =>
      Number(desk.match(new RegExp(`\\.${cls}\\s*\\{[^}]*font-size: ([\\d.]+)px`))?.[1]);
    expect(size('pack-tier-qty')).toBeGreaterThan(11.5);
    expect(size('pack-tier-total')).toBeGreaterThan(14.5);
    expect(size('pack-tier-ea')).toBeGreaterThan(9.5);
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
