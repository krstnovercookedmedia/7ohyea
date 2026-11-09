import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  GRAM_UNIT, MAX_PACK_QTY, WEIGHT_PACK_STEPS, EACH_PACK_STEPS,
  soldByOf, unitForSoldBy, amountFromQty, qtyFromAmount, packSizeError,
  nextPackQty, packGridLabels, baseUnitLabel, priceUnitLabel, perWholeUnit, stockLabel,
} from './productUnit';
import { cleanPackPrices, packTierLabel, CATEGORIES, STRENGTHS } from './products';

const src = (p: string) => readFileSync(path.join(process.cwd(), p), 'utf8');

/**
 * Comments in this repo quote the bugs they guard, so an absence check run on
 * raw source reports the explanation as the fault. Eleven assertions across the
 * codebase have failed that way; assume it applies to any new one.
 */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

const G = { ...GRAM_UNIT };

describe('the two ways a product is sold', () => {
  it('reads a missing unit as sold by the item', () => {
    expect(soldByOf(null)).toBe('each');
    expect(soldByOf(undefined)).toBe('each');
  });

  it('reads a gram unit as sold by weight', () => {
    expect(soldByOf(G)).toBe('weight');
  });

  it('treats an unusable unit as sold by the item, never as weight', () => {
    // A `per` of 0 divides to Infinity on every label and every conversion.
    // Falling back to packs is wrong-but-coherent; the alternative is a price
    // picker reading "Infinity g".
    expect(soldByOf({ label: 'g', per: 0 })).toBe('each');
    expect(soldByOf({ label: 'g', per: Number.NaN })).toBe('each');
    expect(soldByOf({ label: '  ', per: 10 })).toBe('each');
  });

  it('stores null for "each", never undefined', () => {
    // 🔴 JSON.stringify omits undefined keys, so a PATCH carrying
    // `{ unit: undefined }` sends no unit and the row keeps the old one —
    // switching a powder back to tablets would appear to save and do nothing.
    const u = unitForSoldBy('each');
    expect(u).toBeNull();
    expect(JSON.parse(JSON.stringify({ unit: u }))).toHaveProperty('unit');
  });

  it('stores the gram scale for "weight"', () => {
    expect(unitForSoldBy('weight')).toEqual({ label: 'g', per: 10 });
  });
});

describe('grams on screen, tenths in the database', () => {
  it('shows a stored quantity as grams', () => {
    expect(amountFromQty(5, G)).toBe('0.5');
    expect(amountFromQty(10, G)).toBe('1');
    expect(amountFromQty(500, G)).toBe('50');
  });

  it('leaves a pack count alone', () => {
    expect(amountFromQty(100, null)).toBe('100');
    expect(amountFromQty(1, null)).toBe('1');
  });

  it('agrees with the label the storefront prints', () => {
    // The editor and the product page must round a size the same way, or the
    // owner types 0.5 and the tile says something else.
    for (const q of [1, 3, 5, 10, 20, 50, 100, 200, 500]) {
      expect(packTierLabel(q, G)).toBe(`${amountFromQty(q, G)} g`);
    }
  });

  it('converts a typed weight back to tenths', () => {
    expect(qtyFromAmount('0.5', G)).toBe(5);
    expect(qtyFromAmount('1', G)).toBe(10);
    expect(qtyFromAmount('50', G)).toBe(500);
    expect(qtyFromAmount(' 2 ', G)).toBe(20);
  });

  it('round-trips every size the ladder can hold', () => {
    for (let q = 1; q <= MAX_PACK_QTY; q++) {
      expect(qtyFromAmount(amountFromQty(q, G), G)).toBe(q);
      expect(qtyFromAmount(amountFromQty(q, null), null)).toBe(q);
    }
  });

  it('accepts every one-tenth step', () => {
    expect(qtyFromAmount('0.3', G)).toBe(3);
    expect(qtyFromAmount('0.7', G)).toBe(7);
    expect(qtyFromAmount('2.9', G)).toBe(29);
  });

  it('⚠️ at per:10 the float guard cannot fire — measured, not assumed', () => {
    // Multiplying a decimal by ten is exact in this range, so `0.3 * 10` is
    // exactly 3. Recorded because the obvious comment to write here ("binary
    // floating point refuses 0.3") is simply false at this scale, and a guard
    // justified by a fiction is one a later reader deletes for the wrong
    // reason — or keeps for the wrong reason.
    expect(0.3 * 10).toBe(3);
    for (let q = 1; q <= MAX_PACK_QTY; q++) {
      expect(Number.isInteger(Number(String(q / 10)) * 10)).toBe(true);
    }
  });

  it('🔴 the float guard DOES fire on another scale, and is exercised there', () => {
    // `cleanUnit()` accepts any positive `per`, so this branch is reachable by
    // a unit nothing in the catalogue uses today. Pinned on a synthetic value
    // for the same reason `billedTierLb()` is: a branch unreachable through
    // the real constants is still deleted silently if no test reaches it.
    const HUNDREDTHS = { label: 'g', per: 100 };
    expect(Number.isInteger(0.07 * 100)).toBe(false);
    expect(qtyFromAmount('0.07', HUNDREDTHS)).toBe(7);
    expect(qtyFromAmount('0.28', HUNDREDTHS)).toBe(28);
    // and it still refuses a genuine between-steps value on that scale
    expect(qtyFromAmount('0.075', HUNDREDTHS)).toBeNull();
  });

  it('🔴 refuses a weight between steps rather than rounding it', () => {
    // Rounding 0.55 g lands on 0.5 or 0.6 — one sells less than was priced and
    // the other sells more, and neither says so.
    expect(qtyFromAmount('0.55', G)).toBeNull();
    expect(qtyFromAmount('1.25', G)).toBeNull();
    expect(qtyFromAmount('0.05', G)).toBeNull();
  });

  it('refuses a fraction of an item when there is no unit', () => {
    expect(qtyFromAmount('0.5', null)).toBeNull();
    expect(qtyFromAmount('2.5', null)).toBeNull();
  });

  it('refuses nothing, zero and negatives', () => {
    for (const bad of ['', '   ', '0', '-1', '-0.5']) {
      expect(qtyFromAmount(bad, G)).toBeNull();
      expect(qtyFromAmount(bad, null)).toBeNull();
    }
  });

  it('🔴 refuses the literals JavaScript honours and nobody types', () => {
    // `Number('0x10')` is 16 and `Number('1e1')` is 10 — both finite, both in
    // range, both a pack size that came from nowhere. The same reason
    // validateSalePercent carries a pattern beside its numeric check.
    expect(qtyFromAmount('0x10', null)).toBeNull();
    expect(qtyFromAmount('1e1', null)).toBeNull();
    expect(qtyFromAmount('10abc', null)).toBeNull();
    expect(qtyFromAmount('Infinity', null)).toBeNull();
  });

  it('refuses a size past the ceiling', () => {
    expect(qtyFromAmount(String(MAX_PACK_QTY), null)).toBe(MAX_PACK_QTY);
    expect(qtyFromAmount(String(MAX_PACK_QTY + 1), null)).toBeNull();
    expect(qtyFromAmount('100', G)).toBe(MAX_PACK_QTY);
    expect(qtyFromAmount('100.1', G)).toBeNull();
  });

  it('🔴 never produces a quantity the catalogue reader would drop', () => {
    // cleanPackPrices() is what the storefront runs over a stored ladder. A
    // size the editor accepts and it discards is a tier that saves, shows
    // "Saved!", and is silently not for sale.
    const typed = ['0.5', '1', '0.3', '50', '100', '7', '0.1'];
    const ladder: Record<string, number> = {};
    for (const t of typed) {
      const q = qtyFromAmount(t, G);
      if (q !== null) ladder[String(q)] = 9.99;
    }
    expect(Object.keys(ladder).length).toBeGreaterThan(0);
    expect(Object.keys(cleanPackPrices(ladder) || {}).sort())
      .toEqual(Object.keys(ladder).sort());
  });

  it('MAX_PACK_QTY matches what cleanPackPrices enforces', () => {
    expect(cleanPackPrices({ [String(MAX_PACK_QTY)]: 5 })).toEqual({ [String(MAX_PACK_QTY)]: 5 });
    expect(cleanPackPrices({ [String(MAX_PACK_QTY + 1)]: 5 })).toBeUndefined();
  });
});

describe('why a size was refused', () => {
  it('says nothing when the size is fine', () => {
    expect(packSizeError('0.5', G)).toBeNull();
    expect(packSizeError('100', null)).toBeNull();
  });

  it('🔴 names the step in the product\'s own unit', () => {
    // "must be a whole number" is wrong advice on a powder — 0.5 is exactly
    // what should be typed there, so the message has to be about grams.
    const err = packSizeError('0.55', G);
    expect(err).toMatch(/0\.1 g/);
    expect(err).not.toMatch(/whole number/i);
  });

  it('tells a tablet it needs a whole number', () => {
    expect(packSizeError('2.5', null)).toMatch(/whole number/i);
  });

  it('names the ceiling in the right unit', () => {
    expect(packSizeError('200', G)).toMatch(/100 g/);
    expect(packSizeError('5000', null)).toMatch(/1000/);
  });

  it('refuses text and an empty box with different messages', () => {
    expect(packSizeError('', G)).toMatch(/Enter a size/i);
    expect(packSizeError('abc', G)).toMatch(/not a weight in g/i);
    expect(packSizeError('abc', null)).toMatch(/not a number/i);
  });

  it('every refusal from qtyFromAmount has a message, and vice versa', () => {
    // Two rules for one decision drift, and the half that drifts is the one
    // nobody reads — a size silently not written with no error beside it.
    for (const raw of ['', '0', '-1', '0.55', '2.5', '5000', 'abc', '0x10', '0.5', '1', '100']) {
      for (const unit of [G, null]) {
        const ok = qtyFromAmount(raw, unit) !== null;
        expect(packSizeError(raw, unit) === null).toBe(ok);
      }
    }
  });
});

describe('the sizes offered when a row is added', () => {
  it('🔴 starts a powder at half a gram, not a tenth', () => {
    // The tablet ladder starts at 1 and offers 3, which on a powder is 0.1 g
    // and 0.3 g — below anything this shop sells and not a size any of the
    // eight existing powders carries.
    expect(nextPackQty([], G)).toBe(5);
    expect(amountFromQty(nextPackQty([], G), G)).toBe('0.5');
    expect(WEIGHT_PACK_STEPS[0]).toBe(5);
    expect(WEIGHT_PACK_STEPS).not.toContain(1);
    expect(WEIGHT_PACK_STEPS).not.toContain(3);
  });

  it('starts a tablet at one', () => {
    expect(nextPackQty([], null)).toBe(1);
    expect(EACH_PACK_STEPS[0]).toBe(1);
  });

  it('skips sizes already in the ladder', () => {
    expect(nextPackQty([5], G)).toBe(10);
    expect(nextPackQty([5, 10, 20], G)).toBe(50);
    expect(nextPackQty([1, 3], null)).toBe(5);
  });

  it('always offers something new, so the button never appears dead', () => {
    expect(nextPackQty([...WEIGHT_PACK_STEPS], G)).toBe(501);
    expect(nextPackQty([...EACH_PACK_STEPS], null)).toBe(201);
  });

  it('never suggests a size the ladder cannot hold', () => {
    for (const steps of [WEIGHT_PACK_STEPS, EACH_PACK_STEPS]) {
      for (const q of steps) {
        expect(Number.isInteger(q)).toBe(true);
        expect(q).toBeGreaterThanOrEqual(1);
        expect(q).toBeLessThanOrEqual(MAX_PACK_QTY);
      }
    }
  });
});

describe('🔴 the four fields counted in the BASE unit say so', () => {
  it('names one stored unit the way the owner reads it', () => {
    expect(baseUnitLabel(G)).toBe('0.1 g');
    expect(baseUnitLabel({ label: 'g', per: 100 })).toBe('0.01 g');
  });

  it('says nothing for a product sold by the item', () => {
    // A tablet's "one unit" needs no gloss, and rendering one would change
    // four fields on every tablet in the catalogue for nothing.
    expect(baseUnitLabel(null)).toBeNull();
    expect(perWholeUnit(6, null)).toBeNull();
    expect(stockLabel(50, null)).toBeNull();
  });

  it('🔴 restates a per-tenth price per GRAM — the tenfold trap', () => {
    // powder-7oh-93 is price 13 with a 0.5 g tier at $65, i.e. $13 per TENTH
    // of a gram. An owner typing the per-gram figure makes the shop tile and
    // the JSON-LD offer price ten times the truth.
    expect(perWholeUnit(13, G)).toBe(130);
    expect(perWholeUnit(12, G)).toBe(120);
  });

  it('the gloss agrees with the real catalogue ladder', async () => {
    // $13 per 0.1 g must be the same money as the 0.5 g tier at $65.
    const { PRODUCTS } = await import('./products');
    const p = PRODUCTS.find(x => x.id === 'powder-7oh-93');
    expect(p?.unit).toEqual({ label: 'g', per: 10 });
    const perGram = perWholeUnit(p!.price, p!.unit);
    expect(perGram).toBe(130);
    expect(p!.packPrices!['5'] ?? (p!.packPrices as Record<number, number>)[5]).toBe(65);
    expect(perGram! * 0.5).toBe(65);
  });

  it('renders no gloss for a half-typed or unusable figure', () => {
    // `$NaN per g` under the box reads as the editor being broken.
    for (const bad of ['', '.', 'abc', 0, -5, null, undefined]) {
      expect(perWholeUnit(bad, G)).toBeNull();
    }
  });

  it('🔴 restates STOCK in the product\'s own unit', () => {
    // `unitsFor()` reserves qty x pack and pack is tenths, so stock is tenths.
    // Typed as grams it holds a tenth of what was meant.
    expect(stockLabel(1000, G)).toBe('100 g');
    expect(stockLabel(5, G)).toBe('0.5 g');
    expect(stockLabel(0, G)).toBe('0 g');
  });

  it('refuses a negative or unreadable stock rather than glossing it', () => {
    for (const bad of [-1, 'abc', null, undefined]) {
      expect(stockLabel(bad, G)).toBeNull();
    }
  });
});

describe('the admin names a unit on all four fields', () => {
  const panel = noComments(src('src/app/admin/page.tsx'));

  it('resolves the unit once, from the product', () => {
    expect(panel).toMatch(/const editUnit = cleanUnit\(editing\.unit\)/);
    expect(panel).toMatch(/const baseUnit = baseUnitLabel\(editUnit\)/);
  });

  it('🔴 every one of the four names ITS OWN unit in its label', () => {
    // ⚠️ Rewritten 2026-11-09 in the change that made the old form false — it
    // required `baseUnit` on all four, i.e. it pinned the ANSWER rather than
    // the property. The property is unchanged and is checked harder: no field
    // may go unlabelled (that is the tenfold misreading with nothing on screen
    // to catch it), AND each names the basis its own figure is really in.
    //
    // 🔴 The split is the point. Price, cost and compare-at are filled in per
    // the smallest size SOLD — measured: every live powder's `price` equals
    // its own 0.5 g rung — so they read `priceUnit`. `stock` is the one field
    // genuinely counted in tenths, because `unitsFor()` reserves `qty x pack`
    // against it; labelling it 0.5 g would be wrong by five in the direction
    // that OVERSELLS.
    const grid = panel.slice(panel.indexOf('label={`Price (CAD)'));
    const body = grid.slice(0, grid.indexOf('</div>'));
    expect(body.length).toBeGreaterThan(200);
    const basis: Record<string, 'priceUnit' | 'baseUnit'> = {
      'Price (CAD)': 'priceUnit',
      'Cost': 'priceUnit',
      'Compare-at price': 'priceUnit',
      'Stock qty': 'baseUnit',
    };
    for (const [field, want] of Object.entries(basis)) {
      const at = body.indexOf(field);
      expect(at, field).toBeGreaterThanOrEqual(0);
      const label = body.slice(at, at + 160);
      const other = want === 'priceUnit' ? 'baseUnit' : 'priceUnit';
      expect(label, field).toMatch(new RegExp(`${want} \\?`));
      expect(label, field).not.toContain(other);
    }
  });

  it('price and stock additionally restate the figure under the box', () => {
    expect(panel).toMatch(/hint=\{perGramPrice !== null/);
    expect(panel).toMatch(/hint=\{stockInUnit !== null/);
  });

  it('🔴 Field actually RENDERS the hint it accepts', () => {
    // A prop accepted and ignored is this repo's worst kind of survivor — the
    // CopyField NEW chip, where every assertion read a call site.
    const fn = panel.slice(panel.indexOf('function Field({'));
    const body = fn.slice(0, fn.indexOf('\nfunction '));
    expect(body).toMatch(/hint\?: string/);
    expect(body).toMatch(/\{hint &&/);
    expect(body).toMatch(/\{hint\}</);
  });
});

describe('the grid headings', () => {
  it('says grams for a powder and tablets for a tablet', () => {
    expect(packGridLabels(G)).toEqual({ size: 'Size (g)', per: 'Per g' });
    expect(packGridLabels(null)).toEqual({ size: 'Tablets', per: 'Per tablet' });
  });
});

describe('the admin panel actually wires it up', () => {
  const panel = noComments(src('src/app/admin/page.tsx'));

  it('🔴 renders a control for `unit` at all', () => {
    // The whole fault: products.unit was readable by the storefront, writable
    // by the route, and settable nowhere. Without this the Category and
    // Strength dropdowns still SAY powder while the product sells packs of
    // tablets at a per-tablet price.
    expect(panel).toMatch(/<SoldByField/);
    expect(panel).toMatch(/set\('unit',/);
  });

  it('sends null rather than undefined when a product goes back to tablets', () => {
    expect(panel).toMatch(/set\('unit',\s*u\s*\|\|\s*null\)/);
  });

  it('a new product carries the column explicitly', () => {
    const empty = panel.slice(panel.indexOf('EMPTY_PRODUCT'), panel.indexOf('FBAR_INPUT'));
    expect(empty.length).toBeGreaterThan(50);
    expect(empty).toMatch(/unit:\s*null/);
  });

  it('🔴 the pack grid is given the unit', () => {
    // Without it the owner types 0.5 for half a gram, the row is refused as
    // "not a whole number", and typing 5 instead sells half a gram at the
    // price meant for five.
    // ⚠️ Reads the PRODUCT'S unit, not merely that the prop is present.
    // `unit={null}` satisfies a bare `/unit=\{/` while making every powder sell
    // in packs again — the "accepted and ignored" shape this repo records as
    // its worst kind of survivor, after a `CopyField` that could have stopped
    // drawing the NEW chip with two of three surfaces going blank.
    for (const tag of ['<PackPriceField', '<SoldByField', '<SaleField']) {
      const at = panel.indexOf(tag);
      expect(at, tag).toBeGreaterThan(0);
      const call = panel.slice(at, panel.indexOf('/>', at));
      expect(call, tag).toMatch(/unit=\{cleanUnit\(editing\.unit\)/);
    }
  });

  it('🔴 the per-unit column divides by the AMOUNT, not the stored quantity', () => {
    // On a powder `q` is tenths, so `price / q` is the price per tenth of a
    // gram under a heading reading "Per g" — a tenth of the real figure, in
    // the column a ladder is sanity-checked against.
    const fn = panel.slice(panel.indexOf('function PackPriceField'));
    const body = fn.slice(0, fn.indexOf('\nfunction '));
    expect(body).toMatch(/const per =[^;]*amount/);
    expect(body).not.toMatch(/const per =\s*Number\.isFinite\(price\)\s*\?\s*price\s*\/\s*q\s*:/);
  });

  it('🔴 the size box converts rather than parsing a bare integer', () => {
    const fn = panel.slice(panel.indexOf('const setQty'));
    const body = fn.slice(0, fn.indexOf('const addRow'));
    expect(body.length).toBeGreaterThan(50);
    expect(body).toMatch(/qtyFromAmount\(raw, unit\)/);
    expect(body).not.toMatch(/Math\.floor\(Number\(raw\)\)/);
  });

  it('🔴 the size box remounts when the scale changes', () => {
    // It is uncontrolled (`defaultValue`, committed on blur) so that "0." on
    // the way to "0.5" is not reformatted mid-keystroke. The cost is that the
    // value is applied once, at mount — so without a key carrying the scale,
    // switching Sold by relabelled the headings and left the OLD numbers in
    // the boxes: a ladder of 1 and 10 still read "1" and "10" after becoming
    // 0.1 g and 1 g. Found in a browser; every static assertion here passed.
    const fn = panel.slice(panel.indexOf('function PackPriceField'));
    const body = fn.slice(0, fn.indexOf('\nfunction '));
    const box = body.slice(body.indexOf('aria-label={`Pack size') - 400, body.indexOf('aria-label={`Pack size'));
    expect(box).toMatch(/key=\{`size-\$\{unit \? unit\.per : 0\}`\}/);
  });

  it('a refused size is reported, not silently dropped', () => {
    const fn = panel.slice(panel.indexOf('const setQty'));
    expect(fn.slice(0, fn.indexOf('const addRow'))).toMatch(/setSizeError\(/);
    expect(panel).toMatch(/role="alert"[^>]*>\{sizeError\}/);
  });
});

describe('the category and strength menus are derived, not written out', () => {
  const panel = noComments(src('src/app/admin/page.tsx'));

  it('🔴 offers every category a product can carry', () => {
    // `mgm` and `sr17018` were missing from the hand-written list, so the two
    // compounds the shop is careful NOT to file under 7OH could not be chosen
    // at all. A fixture standing beside the code it describes is the
    // `okService()` failure.
    expect(panel).toMatch(/CATEGORIES\s*\.filter\(/);
    expect(panel).not.toMatch(/<option value="tab7oh">/);
    expect(panel).not.toMatch(/<option value="mit">/);
    expect(panel).not.toMatch(/Mit blend/);
  });

  it('🔴 BOTH copies are derived — the filter bar held a second, staler one', () => {
    // The editor's list and the product-list filter were written out
    // separately and had drifted apart: the filter called `mit` "Mit blend",
    // omitted `mgm` and `sr17018` altogether, and offered `pure` as
    // "Powder/pure". Fixing one and leaving the other is how a symptom
    // migrates rather than going away.
    expect(panel.match(/CATEGORIES\.filter\(c => c\.id !== 'all'\)/g) || []).toHaveLength(2);
    expect(panel.match(/Object\.entries\(STRENGTHS\)/g) || []).toHaveLength(2);
  });

  it('🔴 never offers `all`, which is a filter chip and not a category', () => {
    // Stored on a product it matches the All chip and no other, so the product
    // is unreachable from every real filter.
    expect(panel).toMatch(/CATEGORIES\.filter\(c => c\.id !== 'all'\)/);
    expect(CATEGORIES.some(c => c.id === 'all')).toBe(true);
  });

  it('🔴 offers every strength, and none of them is mislabelled "Powder"', () => {
    // The hand-written list labelled `pure` "Powder" — but `pure` is the
    // 100 mg Mitragynine TABLET, renamed by dose in 2026-09 precisely because
    // the same word in two filter rows produced an empty grid. Picking the
    // option that said "Powder" therefore set a tablet strength.
    expect(panel).toMatch(/Object\.entries\(STRENGTHS\)/);
    expect(panel).not.toMatch(/<option value="pure">Powder<\/option>/);
    expect(STRENGTHS.pure.label).toBe('100 mg');
    expect(STRENGTHS.powder.label).toBe('Powder');
  });

  it('every category and strength a shipped product uses can be chosen', async () => {
    const { PRODUCTS } = await import('./products');
    const cats = new Set(CATEGORIES.filter(c => c.id !== 'all').map(c => c.id));
    for (const p of PRODUCTS) {
      expect(cats.has(p.cat), `${p.id} is cat=${p.cat}`).toBe(true);
      expect(Object.keys(STRENGTHS), `${p.id} is strength=${p.strength}`).toContain(p.strength);
    }
  });
});

describe('the module stays import-free', () => {
  it('pulls in nothing — three client components read it', () => {
    // Same rule as shippingRates.ts / fx.ts / packStock.ts: an import here
    // ships to every visitor, and `products.ts` alone is ~1,100 lines.
    const raw = src('src/lib/productUnit.ts');
    expect(noComments(raw)).not.toMatch(/\bimport\b/);
    expect(noComments(raw)).not.toMatch(/\brequire\(/);
  });

  it('reads no clock and no environment', () => {
    const raw = noComments(src('src/lib/productUnit.ts'));
    expect(raw).not.toMatch(/Date\.now|new Date\(/);
    expect(raw).not.toMatch(/process\.env/);
  });
});

describe('the products route validates unit server-side', () => {
  const route = readFileSync('src/app/api/admin/products/route.ts', 'utf8');
  it('checks unit on create and on edit', () => {
    expect(route).toMatch(/function unitError/);
    expect(route).toMatch(/saleError\(body\) \|\| soldOutError\(body\) \|\| unitError\(body\)/);
    expect(route).toMatch(/saleError\(fields\) \|\| soldOutError\(fields\) \|\| unitError\(fields\)/);
  });
  it('requires a whole-number divisor', () => {
    expect(route).toMatch(/Number\.isInteger\(n\) \|\| n < 1/);
  });
});

/**
 * The three money fields are labelled by the smallest size SOLD (2026-11-09).
 *
 * Owner: *"its still 0.1, it should be 0.5"*. Every live powder already holds
 * its 0.5 g figure in `price` — so the stored data was right and the base-unit
 * label was what disagreed with it. A label change only: nothing stored moves,
 * and `stock` keeps the base unit because it is the one field really counted
 * in tenths.
 */
describe('priceUnitLabel', () => {
  const G = { label: 'g', per: 10 };

  it('names the smallest ladder size, not the base unit', () => {
    // MGM-15-powder's real ladder, read off the live catalogue.
    expect(priceUnitLabel(G, [5, 10, 20, 30, 50, 100])).toBe('0.5 g');
  });

  it('follows a ladder that really does start at a tenth', () => {
    expect(priceUnitLabel(G, [1, 5, 10])).toBe('0.1 g');
  });

  it('falls back to the base unit with no ladder — what packPrice then charges', () => {
    expect(priceUnitLabel(G, [])).toBe('0.1 g');
    expect(priceUnitLabel(G)).toBe('0.1 g');
  });

  it('ignores junk rungs rather than labelling by one', () => {
    expect(priceUnitLabel(G, [0, -5, 1.5, NaN, 2000, 5, 10])).toBe('0.5 g');
  });

  it('is null for a tablet, so its labels are untouched', () => {
    expect(priceUnitLabel(undefined, [1, 10])).toBeNull();
    expect(priceUnitLabel(null as never, [1, 10])).toBeNull();
  });
});

describe('perWholeUnit reads the same basis the label names', () => {
  const G = { label: 'g', per: 10 };

  it('glosses MGM-15 as its ladder does, not ten times it', () => {
    // 58 per 0.5 g is $116/g — the ladder's own rate. The old reading was 580.
    expect(perWholeUnit(58, G, [5, 10, 20, 30, 50, 100])).toBe(116);
  });

  it('still reads per-tenth when the ladder sells a tenth', () => {
    expect(perWholeUnit(13, G, [1, 5, 10])).toBe(130);
  });

  it('and with no ladder at all', () => {
    expect(perWholeUnit(13, G, [])).toBe(130);
    expect(perWholeUnit(13, G)).toBe(130);
  });

  it('is null for a tablet and for a half-typed box', () => {
    expect(perWholeUnit(13, undefined, [5])).toBeNull();
    expect(perWholeUnit('', G, [5])).toBeNull();
    expect(perWholeUnit('abc', G, [5])).toBeNull();
    expect(perWholeUnit(0, G, [5])).toBeNull();
  });
});

describe('the admin editor feeds the label and the gloss one ladder', () => {
  const panel = noComments(src('src/app/admin/page.tsx'));

  it('reads the ladder off the product being edited', () => {
    expect(panel).toMatch(/const editPackQtys = Object\.keys\(editing\.pack_prices \|\| \{\}\)\.map\(Number\)/);
    expect(panel).toMatch(/const priceUnit = priceUnitLabel\(editUnit, editPackQtys\)/);
  });

  it('🔴 glosses the figure on the SAME basis the label names', () => {
    // Leaving the gloss on the base unit puts a visibly false number on
    // screen: `58` under "per 0.5 g", read back as "= $580.00 per g".
    expect(panel).toMatch(/perWholeUnit\(editing\.price, editUnit, editPackQtys\)/);
    expect(panel).toMatch(/perWholeUnit\(editing\.cost, editUnit, editPackQtys\)/);
  });
});
