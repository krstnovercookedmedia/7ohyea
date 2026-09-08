import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { RED, RED_ON_DARK, RED_DEEP, RED_RGB, redAlpha } from './brand';

// The brand red was written out by hand in 48 places across 16 files and had
// drifted into four different values — the site ran #8f1320 while every
// transactional email used #a4122b. Nothing caught it, because the site and an
// email are never on screen together. This is the check that would have.
//
// Static: reads the source, needs no browser and no credentials, so it runs in
// CI like any other test.

/** Hexes that may legitimately appear alongside the brand family. */
const ALLOWED = new Set([
  RED, RED_ON_DARK, RED_DEEP,
  // No longer used as a colour: the primary button's gradient used to start
  // here, a shade LIGHTER than the logo, which is why buttons at rest read as
  // faded next to the header. It now starts on RED. Kept allow-listed because
  // the hex still appears in the note in globals.css explaining that, and the
  // point of the note is that a reader can check the number.
  '#e25453',
  '#d82624', // gradient stop, darker RED
  // Destructive actions in /admin. Deliberately NOT the brand red: "delete this
  // order" must not look like a brand button.
  '#c0392b',
  // Tablet colours sampled from the actual product photographs (ProductCard).
  '#e88888', '#e8918a',
  // Sampled off public/photos/newsletter-bc.webp, which is supplied with a red wash
  // already baked into its left quarter. Unlike every other entry here this is
  // NOT used as a colour anywhere — it appears once, in a comment in page.tsx,
  // recording why that panel's overlay stops at 14% instead of 62%. Kept as a
  // number rather than prose because the whole point is that it is close to
  // --forest without being it, and a reader has to be able to check that.
  '#ec4e45',
  // What a white alpha composites to over --forest: rgba(255,255,255,.14) on
  // the brand red is this. Comment-only in globals.css and css.test.ts, and
  // like the two entries above it is kept as a number because the note's whole
  // point is that a reader can check how close to --forest it is — that
  // closeness is why the client read those fields as "faded red".
  '#e25c5b',
  // Mastercard's left circle, in the payment marks on the home page. A brand
  // mark owned by someone else: it is not ours to bring onto the brand red, and
  // changing it to match would make the logo wrong rather than on-brand. The
  // other three marks (Visa blue, the Mastercard amber and overlap, USDC blue,
  // Interac amber) are far enough from red that isRed() never sees them.
  '#eb001b',
]);

/** Same rule for rgb()/rgba() triplets. */
const ALLOWED_RGB = new Set([
  RED_RGB.replace(/\s/g, ''),  // 223,65,63
  '191,34,32',                 // RED_DEEP
]);

function sources(dir = 'src'): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { out.push(...sources(p)); continue; }
    if (!/\.(ts|tsx|css)$/.test(name)) continue;
    if (p.endsWith(join('config', 'brand.ts')) || name === 'brand.test.ts') continue;
    out.push(p);
  }
  return out;
}

/**
 * A red, as opposed to an orange, a pink or a warning amber.
 *
 * `abs(g - b) < 30` is what separates red from orange: #a05208 (the genuine
 * warning amber) has g=82 b=8, a gap of 74, and is correctly ignored, while
 * #df413f has g=65 b=63 and is caught.
 */
function isRed(r: number, g: number, b: number): boolean {
  return r > 90 && r > g + 45 && r > b + 45 && Math.abs(g - b) < 30;
}

function hexIsRed(hex: string): boolean {
  const h = hex.toLowerCase();
  return isRed(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16));
}

describe('brand red is defined in exactly one place', () => {
  it('has no stray red hex anywhere in src', () => {
    const strays: string[] = [];
    for (const file of sources()) {
      const text = readFileSync(file, 'utf8');
      for (const hex of text.match(/#[0-9a-fA-F]{6}/g) || []) {
        const h = hex.toLowerCase();
        if (hexIsRed(h) && !ALLOWED.has(h)) strays.push(`${file}: ${hex}`);
      }
    }
    expect(strays, `Unrecognised red(s). Import from src/config/brand.ts, or add to ALLOWED with a reason:\n${strays.join('\n')}`)
      .toEqual([]);
  });

  it('has no stray red rgb()/rgba() triplet either', () => {
    // The old red hid here as well: rgba(143,19,32,.18) is #8f1320 in disguise,
    // and a hex-only search reports the file clean.
    const strays: string[] = [];
    for (const file of sources()) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
        const [r, g, b] = [+m[1], +m[2], +m[3]];
        if (isRed(r, g, b) && !ALLOWED_RGB.has(`${r},${g},${b}`)) strays.push(`${file}: rgb(${r},${g},${b})`);
      }
    }
    expect(strays, `Unrecognised red triplet(s):\n${strays.join('\n')}`).toEqual([]);
  });

  it('keeps the CSS token and the TS constant in step', () => {
    // globals.css can't import the module — email clients and CSS both need a
    // literal — so --forest is the one duplicate, asserted rather than trusted.
    const css = readFileSync(join('src', 'app', 'globals.css'), 'utf8');
    const m = css.match(/--forest:\s*(#[0-9a-fA-F]{6})/);
    expect(m, '--forest not found in globals.css').toBeTruthy();
    expect(m![1].toLowerCase()).toBe(RED);
  });

  it('keeps the rgb triplet in step with the hex', () => {
    // These are two spellings of one colour and are edited by hand, so they can
    // disagree — and a wrong triplet only shows up as a subtly off-hue glow,
    // which nobody notices.
    const [r, g, b] = RED_RGB.split(',').map(n => +n.trim());
    expect([r, g, b]).toEqual([
      parseInt(RED.slice(1, 3), 16),
      parseInt(RED.slice(3, 5), 16),
      parseInt(RED.slice(5, 7), 16),
    ]);
    expect(redAlpha(0.18)).toBe(`rgba(${RED_RGB}, 0.18)`);
  });

  it('has RED and RED_ON_DARK as separate exports even while equal', () => {
    // They hold the same value today: #df413f clears 3:1 on white AND on
    // near-black, which #8f1320 never did (2.11:1 on near-black). Both names
    // stay so that a future contrast fix to one ground doesn't have to be
    // untangled from the other's call sites. Equal is fine; missing is not.
    expect(RED_ON_DARK).toBeTruthy();
    expect(RED_DEEP).not.toBe(RED);
  });
});
