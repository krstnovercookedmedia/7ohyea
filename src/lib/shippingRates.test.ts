import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FLAT_RATE_FALLBACK, FREE_SHIPPING_MIN, qualifiesForFreeShipping } from './shippingRates';

// This module exists to be importable from the CLIENT. `cart/page.tsx` and the
// home page both read these numbers, and the natural home for them (shipping.ts)
// carries eleven hundred lines of Shippo and ClickShip code plus reportError,
// which reaches createServiceClient. Importing that from a client component
// would ship the whole carrier integration to every visitor's browser to read
// two constants.
//
// Same split, and the same failure mode, as uploadKey.ts vs upload.ts — where a
// stray `node:crypto` either fails the build or ships a polyfill to every
// visitor. A test is the only thing that keeps it clean, because adding an
// import here looks harmless and the cost shows up in the bundle, not the diff.

const SRC = readFileSync(path.join(process.cwd(), 'src', 'lib', 'shippingRates.ts'), 'utf8');

describe('shippingRates stays importable from the browser', () => {
  it('has no imports at all', () => {
    const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const imports = [...code.matchAll(/^\s*import\s.+$/gm)].map(m => m[0].trim());
    expect(imports, `shippingRates.ts must stay dependency-free:\n${imports.join('\n')}`).toEqual([]);
    expect(code).not.toMatch(/\brequire\s*\(/);
  });

  it('reads nothing from the environment', () => {
    // An env-configurable threshold would silently contradict the copy: the
    // number is written into prose on /shipping, the home page and three city
    // pages, and no environment variable can rewrite those.
    expect(SRC.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/process\.env/);
  });
});

describe('free shipping threshold', () => {
  it('waives at the threshold and not a cent below', () => {
    expect(qualifiesForFreeShipping(FREE_SHIPPING_MIN)).toBe(true);
    expect(qualifiesForFreeShipping(FREE_SHIPPING_MIN + 0.01)).toBe(true);
    expect(qualifiesForFreeShipping(FREE_SHIPPING_MIN - 0.01)).toBe(false);
  });

  it('does not waive on an empty cart', () => {
    // A $0 subtotal must not qualify — otherwise an empty cart shows "Free"
    // where it should show nothing at all.
    expect(qualifiesForFreeShipping(0)).toBe(false);
  });

  it('sits above the flat rate it waives', () => {
    // Sanity, not pedantry: a threshold at or below the shipping charge would
    // make the flat rate unreachable and the offer meaningless.
    expect(FREE_SHIPPING_MIN).toBeGreaterThan(FLAT_RATE_FALLBACK);
  });
});
