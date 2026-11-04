// 🔴 EVERY PAGE STATES ITS OWN TITLE, AND THE APPLE ICON IS OPAQUE.
//
// Two unrelated gaps found by the same audit, pinned together because they
// fail the same way: silently, on a surface nobody looks at while developing.
//
// 1. `/checkout/success` was the only `page.tsx` in the app with no metadata of
//    its own, so it fell through to the ROOT layout — whose `title.default` is
//    the home page's head term. A customer who had just paid saw a tab reading
//    "Buy 7oh Canada | Buy MGM 15 Canada". Nothing was broken, nothing logged,
//    and the page is reachable only by an outside redirect, so nobody here
//    would ever have loaded it.
//
// 2. `src/app/apple-icon.png` has to be flattened onto white, because **iOS
//    composites a transparent home-screen icon onto BLACK**. The disc is
//    inscribed in its square, so with alpha left on, the four corners come back
//    as black wedges — and iOS's squircle mask is wider than the circle, so it
//    does not hide them. The only way to see that is to add the site to an
//    iPhone home screen, which no test and no browser check here does.
//
// 🔑 BOTH ASSERTIONS READ THE ARTEFACT, NOT THE GENERATOR. `render-logo.mjs`
// could be rewritten tomorrow; what must stay true is the property of the file
// it emits. Pinning `bg:` in the script instead would pin the mechanism — the
// failure this repo has recorded on `shippedEmail.test.ts`, `clearableFields`
// and `pagedRows` — and would pass against a hand-edited PNG.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const APP = new URL('../app/', import.meta.url).pathname;

/** Every `page.tsx` under `src/app`, as paths relative to `src/app`. */
function pages(dir = APP, rel = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...pages(abs, rel ? `${rel}/${name}` : name));
    else if (name === 'page.tsx') out.push(rel);
  }
  return out.sort();
}

const DECLARES = /export const metadata|export async function generateMetadata|export function generateMetadata/;

/**
 * Where a page's title really comes from: its own file, or the closest
 * ancestor layout that declares metadata.
 *
 * 🔴 The ROOT layout is excluded on purpose, and that exclusion is the whole
 * test. It declares `title.default`, so with it counted EVERY page resolves a
 * title and this sweep would pass against anything — including the bug it was
 * written for. Stopping one level short is what makes it mean "states its own".
 */
function titleSource(rel: string): string | null {
  if (DECLARES.test(readFileSync(join(APP, rel, 'page.tsx'), 'utf8'))) return `${rel}/page.tsx`;
  const parts = rel ? rel.split('/') : [];
  for (let i = parts.length; i > 0; i--) {
    const layout = join(APP, ...parts.slice(0, i), 'layout.tsx');
    if (existsSync(layout) && DECLARES.test(readFileSync(layout, 'utf8'))) {
      return `${parts.slice(0, i).join('/')}/layout.tsx`;
    }
  }
  return null;
}

describe('every page states its own title', () => {
  const all = pages();

  it('found the pages it is meant to be reading', () => {
    // A derived list that silently came back empty passes against anything —
    // the guard that matched nothing, shipped more than once in this repo.
    expect(all.length).toBeGreaterThanOrEqual(20);
    expect(all).toContain('shop');
    expect(all).toContain('checkout/success');
  });

  // ⚠️ The home page is the ONE legitimate exception: the root layout's
  // `title.default` IS its title in Google, set verbatim by the owner on
  // 2026-09-22 and deliberately not templated. Excluding it here is not a hole
  // — there is nowhere else for that string to live.
  for (const rel of pages().filter(p => p !== '')) {
    it(`/${rel} resolves a title without falling through to the root`, () => {
      expect(
        titleSource(rel),
        `/${rel} declares no metadata and has no ancestor layout that does, so it inherits the root layout's title.default — the home page's head term. Add a layout.tsx beside its page.tsx.`,
      ).not.toBeNull();
    });
  }
});

/**
 * Width, height and colour type out of a PNG's IHDR, which is always the first
 * chunk and always at a fixed offset: 8-byte signature, 4-byte length, 4-byte
 * type, then width(4) height(4) bitDepth(1) colourType(1).
 *
 * Parsed by hand rather than through sharp so this stays a fast pure test with
 * no image decoder in it. Colour types 4 and 6 are the two that carry alpha.
 */
function ihdr(rel: string) {
  const b = readFileSync(new URL(`../${rel}`, import.meta.url));
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colourType: b[25] };
}

const HAS_ALPHA = [4, 6];

describe('the Apple touch icon', () => {
  it('exists where Next looks for it', () => {
    // The `apple-icon` file convention emits the <link rel="apple-touch-icon">
    // itself, so there is no tag to keep in step — but equally nothing fails if
    // the file simply is not there, and iOS falls back to a screenshot of the
    // page. Generated by `node scripts/render-logo.mjs`.
    expect(existsSync(new URL('../app/apple-icon.png', import.meta.url))).toBe(true);
  });

  it('is 180×180, the size iOS asks for', () => {
    const { w, h } = ihdr('app/apple-icon.png');
    expect([w, h]).toEqual([180, 180]);
  });

  it('🔴 carries NO alpha channel — iOS paints transparency black', () => {
    const { colourType } = ihdr('app/apple-icon.png');
    expect(
      HAS_ALPHA.includes(colourType),
      'apple-icon.png has an alpha channel. iOS does not honour it: it composites a home-screen icon onto BLACK, so the disc gets black corners. Re-run `node scripts/render-logo.mjs`, which flattens this one onto white.',
    ).toBe(false);
  });

  it('⚠️ and the FAVICON still does, which is the opposite requirement', () => {
    // The mirror mutation: a sweep that "tidied" every raster onto a white
    // ground would put a white square behind the mark in a dark browser tab.
    // Only the Apple icon wants flattening.
    const { colourType } = ihdr('app/icon.png');
    expect(HAS_ALPHA.includes(colourType), 'icon.png lost its transparency').toBe(true);
  });
});
