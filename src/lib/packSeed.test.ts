import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS, packOffered, packTiersFor, smallestPackFor, packTierLabel, packPrice, type Product } from './products';

/**
 * The pack picker's selection survives the catalogue landing.
 *
 * Reported live 2026-11-09 on `MGM-15-powder`: *".5g of this keeps coming up as
 * .1g in the cart"*, with an order screenshot reading
 * `1x 98% Pure MGM-15 Powder   0.1 g` — a size that product does not sell.
 *
 * 🔑 **The product page holds TWO catalogues in sequence and the picker was
 * seeded from the first one.** `products` starts as the bundled `PRODUCTS` and
 * is replaced by `/api/products`; a product added through /admin is in the
 * second and not the first, so the opening render resolves `p` to
 * `products[0]` — a TABLET — and `useState(() => smallestPackFor(p))` froze the
 * answer for that tablet at `1`. A lazy initialiser never runs again, so the
 * tiles relabelled themselves to 0.5 g / 1 g and the SELECTION stayed on a tier
 * that is not among them.
 */

const PAGE = readFileSync(join(process.cwd(), 'src/app/product/[id]/page.tsx'), 'utf8');

/** This repo's prose quotes the bug being guarded, so every source check reads the code only. */
function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/**
 * The product exactly as the owner had it in /admin when this was reported:
 * sold by weight, a ladder of 0.5 g and 1 g, and nothing at 0.1 g.
 */
const MGM: Product = {
  id: 'MGM-15-powder',
  name: '98% Pure MGM-15 Powder',
  sub: 'Mid strength',
  cat: 'mgm', strength: 'powder', tone: 't1',
  price: 58,
  unit: { label: 'g', per: 10 },
  packPrices: { 5: 65, 10: 130 },
  count: '', mg: '', purity: '', form: '', rating: 0, reviews: 0,
  blurb: '', use: '', serving: '',
} as unknown as Product;

describe('packOffered', () => {
  it('accepts a size the ladder really carries', () => {
    expect(packOffered(MGM, 5)).toBe(true);
    expect(packOffered(MGM, 10)).toBe(true);
  });

  it('REFUSES 0.1 g on a powder whose ladder starts at 0.5 g', () => {
    // The whole defect in one line: `1` is what the tablet-seeded picker held.
    expect(packOffered(MGM, 1)).toBe(false);
  });

  it('refuses a size between the rungs, and one past the top', () => {
    expect(packOffered(MGM, 7)).toBe(false);
    expect(packOffered(MGM, 50)).toBe(false);
  });

  it('refuses a sold-out tier, so the picker cannot open on a disabled button', () => {
    const gone = { ...MGM, soldOutPacks: [5] } as unknown as Product;
    expect(packOffered(gone, 5)).toBe(false);
    expect(packOffered(gone, 10)).toBe(true);
  });

  it('follows the PACK_TIERS fallback for a product with no ladder', () => {
    const tablet = { ...MGM, unit: null, packPrices: null, cat: 'tab7oh' } as unknown as Product;
    expect(packOffered(tablet, 1)).toBe(true);
    expect(packOffered(tablet, 100)).toBe(true);
    expect(packOffered(tablet, 7)).toBe(false);
  });

  it('agrees with packTiersFor rather than keeping its own list', () => {
    for (const t of packTiersFor(MGM)) expect(packOffered(MGM, t.qty)).toBe(!t.soldOut);
  });
});

describe('the reported failure, reproduced on the real catalogues', () => {
  it('the bundled catalogue does NOT carry the product, which is what starts it', () => {
    // If it were bundled, `products.find(id)` would succeed on the first render
    // and the picker would have been seeded correctly all along.
    expect(PRODUCTS.some(p => p.id === MGM.id)).toBe(false);
  });

  it('seeding from the stand-in tablet yields 1, and 1 renders as 0.1 g', () => {
    const standIn = PRODUCTS[0];
    expect(standIn.unit ?? null).toBeNull();
    const seeded = smallestPackFor(standIn);
    expect(seeded).toBe(1);
    // This is the string the owner photographed on a real order.
    expect(packTierLabel(seeded, MGM.unit)).toBe('0.1 g');
  });

  it('and prices that phantom size off `qty x price`, not off the ladder', () => {
    // $58 for a size the shop does not sell, beside a real 0.5 g at $65.
    expect(packPrice(MGM, 1)).toBe(58);
    expect(packPrice(MGM, 5)).toBe(65);
  });

  it('re-seeding moves it to the smallest size actually sold', () => {
    const corrected = packOffered(MGM, 1) ? 1 : smallestPackFor(MGM);
    expect(corrected).toBe(5);
    expect(packTierLabel(corrected, MGM.unit)).toBe('0.5 g');
  });

  it('every bundled powder would have been unaffected, which is why this hid', () => {
    for (const p of PRODUCTS.filter(x => x.unit)) {
      // Found on the first render, so seeded from its own ladder.
      expect(packOffered(p, smallestPackFor(p))).toBe(true);
    }
  });
});

describe('the product page keeps both halves', () => {
  const code = noComments(PAGE);

  it('still seeds the picker in the initialiser', () => {
    // Dropping this for the effect alone would render one frame on whatever
    // `useState(1)` happens to be before the effect runs.
    expect(code).toMatch(/useState\(\(\)\s*=>\s*smallestPackFor\(p\)\)/);
  });

  it('re-seeds in an effect keyed on the resolved product', () => {
    const at = code.indexOf('setPack(prev =>');
    expect(at).toBeGreaterThan(-1);
    const tail = code.slice(at, at + 160);
    expect(tail).toMatch(/\}, \[p\]\);/);
  });

  it('corrects only a selection the product cannot honour', () => {
    // 🔴 `setPack(smallestPackFor(p))` passes a bare "the effect exists" check
    // and throws away the size the customer just picked on every catalogue
    // refresh. The guard is what makes the effect safe to run.
    expect(code).toMatch(/setPack\(prev\s*=>\s*\(packOffered\(p, prev\)\s*\?\s*prev\s*:\s*smallestPackFor\(p\)\)\)/);
  });

  it('sends the selected pack to the cart and to Buy it now', () => {
    expect(code).toMatch(/addItem\(p\.id, qty, hasPacks \? pack : 1\)/);
    expect(code).toMatch(/startBuyNow\(p\.id, qty, hasPacks \? pack : 1\)/);
  });
});
