import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { packPrice } from './products';
import { PRODUCTS } from './products';

// 🔴 THE CART PRICES ITS ROWS AND ITS SUBTOTAL FROM ONE CATALOGUE.
//
// Kyle, 2026-09-28, with a screenshot: *"totals are wrong in the cart… come up
// several times now"*. The line read **$178.50** and the subtotal **$300.00**,
// with the tax and the total both computed off the $300.
//
// 🔑 Neither number was a rounding slip — they are the SAME product priced from
// two different lists. `/cart` kept its own `useState<Product[]>(PRODUCTS)` and
// filled it from `/api/products`, while `totalFor()` prices from the zustand
// store's catalogue, which `<CatalogSync/>` fills from a SEPARATE request. Two
// lists, two fetches, and nothing anywhere compared them.
//
// The bundled fallback is what makes the gap so wide: tablets carry no pack
// ladder in `products.ts` (deliberately — it is an outage stand-in), so
// `packListPrice` falls through to `price × qty` and a 100-pack of a $3.00
// tablet prices at $300 instead of the $178.50 the database says.

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const noComments = (s: string) =>
  s.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ⚠️ Comment-stripped. This page's own prose now names `PRODUCTS`, `useState`
// and the two prices while explaining the bug, so a raw-source check reports
// the explanation as the fault. The `noComments()` rule, for the eighth time.
const CART = noComments(read('src/app/cart/page.tsx'));
const STORE = noComments(read('src/lib/cart.ts'));

describe('🔴 the cart has ONE catalogue', () => {
  it('reads it from the store, not from local state', () => {
    // The property, stated directly: `totalFor` prices from `useCart`'s
    // catalogue, so the rows must come from the same object or the two can
    // disagree. Destructured from `useCart()` alongside `totalFor` itself.
    expect(CART).toMatch(/catalog,\s*setCatalog,?\s*\n?\s*\}\s*=\s*useCart\(\)/);
  });

  it('🔴 never declares a catalogue of its own', () => {
    // The exact mutation that caused the report. A second list here is
    // undetectable on screen until the two happen to differ, which needs a
    // product whose database price is not `price × qty` — i.e. every pack.
    expect(CART).not.toMatch(/useState<Product\[\]>/);
    expect(CART).not.toMatch(/\[\s*catalog\s*,\s*setCatalog\s*\]\s*=\s*useState/);
  });

  it('⚠️ does not import the bundled fallback at all', () => {
    // Nothing on this page has a legitimate reason to reach for it: the store
    // already starts from it and already falls back to it. An import is the
    // first step back to a second list.
    expect(CART).not.toMatch(/\bPRODUCTS\b/);
  });

  it('🔴 its /api/products fetch writes into the STORE', () => {
    // And that is the second half of the fix, not a detail. `<CatalogSync/>`
    // runs its effect ONCE per session and never retries, so a single 4s
    // timeout on whatever page the customer landed on left the store holding
    // the bundled list for the rest of the visit, with nothing to correct it.
    const fetchIdx = CART.indexOf("fetchWithTimeout('/api/products')");
    expect(fetchIdx).toBeGreaterThan(-1);
    // ⚠️ The end of the effect, found by the NEXT `}, [` rather than by a
    // literal dependency list. Anchoring on `'}, [setCatalog]);'` made this
    // assertion vacuous the moment the deps changed: `indexOf` answered -1,
    // `slice(fetchIdx, -1)` ran to the end of a 2,000-line file, and every
    // pattern below matched something further down. A mutation dropping the
    // deps survived on exactly that. **Slice to the boundary you mean, and
    // check you found it.**
    const end = CART.indexOf('}, [', fetchIdx);
    expect(end).toBeGreaterThan(fetchIdx);
    const effect = CART.slice(fetchIdx, end);
    expect(effect.length).toBeLessThan(500);
    expect(effect).toMatch(/setCatalog\(d\.products\)/);
    // Guarded, so a failed read cannot empty the catalogue.
    expect(effect).toMatch(/d\.products\?\.length/);
    // ⚠️ Recorded as EQUIVALENT rather than tested around: changing the deps to
    // `[]` is not a defect. `setCatalog` is referentially stable in zustand, so
    // both spellings run the effect exactly once on mount. Naming it is for the
    // reader and for the lint rule, not for behaviour.
  });
});

describe('the store is the only thing that prices a line', () => {
  it('totalFor reads the store catalogue and packPrice', () => {
    expect(STORE).toMatch(/totalFor:\s*\(lines\)\s*=>[\s\S]{0,200}get\(\)\.catalog/);
    expect(STORE).toMatch(/packPrice\(p,\s*i\.pack\s*\?\?\s*1\)\s*\*\s*i\.qty/);
  });

  it('🔴 setCatalog still refuses an empty list', () => {
    // The cart page now calls it too, so a second caller must not be able to
    // wipe the catalogue — an empty payload means the database could not be
    // read, not that the shop sold out.
    expect(STORE).toMatch(/products\.length === 0\) return \{\}/);
  });
});

describe('🔑 why the two lists diverged so far — the fallback has no ladder', () => {
  // This is not a bug in `products.ts`; it is why a mismatch is worth $121.50
  // rather than a cent, and why it can never show up on a single tablet.
  const mojito = PRODUCTS.find(p => p.id === 'mojito-15');

  it('reproduces the reported $300.00 from the bundled catalogue', () => {
    expect(mojito).toBeTruthy();
    expect(mojito!.packPrices).toBeFalsy();
    expect(packPrice(mojito!, 100)).toBe(300);
  });

  it('⚠️ and agrees with the database price on a SINGLE unit', () => {
    // Which is exactly why this hid for so long: at pack 1 the two catalogues
    // return the same number, so nothing looks wrong until somebody buys a
    // pack. A test built on a single tablet would pass against the bug.
    expect(packPrice(mojito!, 1)).toBe(mojito!.price);
  });

  it('prices a real ladder from the ladder, not from price × qty', () => {
    const withLadder = { ...mojito!, packPrices: { '100': 178.5 } };
    expect(packPrice(withLadder, 100)).toBe(178.5);
  });
});
