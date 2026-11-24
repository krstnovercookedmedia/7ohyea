// Every cart line carries the SIZE the customer actually chose.
//
// Kyle, 2026-11-24, over a photograph of `ORD-MWTR4W9P`: ".5 81 powder is
// coming up as .1 for some reason still".
//
// 🔴 THE FAILURE IS SILENT AND IT IS A REAL SIZE MISMATCH, not a display slip.
// `addItem(id, qty = 1, pack = 1)` defaults the pack, so a call that omits it
// books `pack: 1`. On a tablet that is one tablet. On a POWDER `pack` is
// tenths of a gram, so it is 0.1 g — and `powder-7oh-81` does not sell 0.1 g
// at all: its ladder is {5,10,20,30,50,100} and its own copy reads "Sold by
// weight · from 0.5 g". The order then prices through `packPrice`'s
// `qty × price` fallback, so nothing throws, nothing logs, and the line looks
// ordinary on every screen.
//
// 🔑 THE GUARD IS THE INVARIANT, NOT ONE CHECK PER CALL SITE. This has now
// been fixed three times in three different files — the order-detail reorder
// (`orderLine.test.ts`), the product page's pack seed (`packSeed.test.ts`),
// and `BuyItAgain`, which is a SECOND product grid that was never swept when
// `ProductCard` went browse-only on 2026-09-06. A per-file check only ever
// covers the files somebody remembered; the forgotten one is the one that
// sells a size nobody offers.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS } from './products';

const SRC = join(process.cwd(), 'src');

const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { sourceFiles(p, out); continue; }
    if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
    out.push(p);
  }
  return out;
}

/**
 * The argument list of every `fn(` call in `src`, balanced over nested parens
 * so an inline arrow or an object literal cannot truncate it. A regex that
 * stops at the first `)` reports `addItem(it.id, it.qty || 1, it.pack || 1)`
 * correctly but mis-reads anything carrying a call of its own — and a check
 * that fails against correct code gets loosened until it catches nothing.
 */
function callsTo(fn: string): { file: string; args: string[]; text: string }[] {
  const found: { file: string; args: string[]; text: string }[] = [];
  for (const file of sourceFiles(SRC)) {
    const code = noComments(readFileSync(file, 'utf8'));
    const re = new RegExp(`(?<![\\w.])${fn}\\(`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(code))) {
      let depth = 1, i = m.index + m[0].length;
      const start = i;
      while (i < code.length && depth > 0) {
        const c = code[i];
        if (c === '(' || c === '[' || c === '{') depth++;
        else if (c === ')' || c === ']' || c === '}') depth--;
        i++;
      }
      if (depth !== 0) continue; // unbalanced — not a call we can read
      const inner = code.slice(start, i - 1);
      // Split on TOP-LEVEL commas only.
      const args: string[] = [];
      let d = 0, cur = '';
      for (const c of inner) {
        if (c === '(' || c === '[' || c === '{') d++;
        if (c === ')' || c === ']' || c === '}') d--;
        if (c === ',' && d === 0) { args.push(cur.trim()); cur = ''; continue; }
        cur += c;
      }
      if (cur.trim()) args.push(cur.trim());
      found.push({ file: file.replace(SRC, 'src'), args, text: `${fn}(${inner})` });
    }
  }
  return found;
}

describe('the pack argument is never left to default', () => {
  it('self-check: the sweep finds the real call sites', () => {
    // A sweep that silently matched nothing would pass against anything.
    const calls = callsTo('addItem');
    expect(calls.length, 'found no addItem( calls at all — the parser is broken').toBeGreaterThanOrEqual(3);
    expect(calls.some(c => c.file.includes('product'))).toBe(true);
  });

  it('🔴 every addItem() call passes a pack', () => {
    const bad = callsTo('addItem')
      // The store's own definition and type declaration are not call sites.
      .filter(c => !c.file.endsWith('cart.ts'))
      .filter(c => c.args.length < 3);
    expect(
      bad.map(c => `${c.file}: ${c.text}`),
      'addItem() without a pack books pack:1 — 0.1 g on a powder, a size most do not sell',
    ).toEqual([]);
  });

  it('🔴 every startBuyNow() call passes a pack', () => {
    // Same default, same consequence, on the express path that skips the cart.
    const bad = callsTo('startBuyNow')
      .filter(c => !c.file.endsWith('cart.ts'))
      .filter(c => c.args.length < 3);
    expect(bad.map(c => `${c.file}: ${c.text}`)).toEqual([]);
  });

  it('the default that makes this dangerous is still there', () => {
    // If `pack` ever becomes required the sweep is redundant rather than
    // wrong — but while it defaults, omitting it is a silent size change.
    const cart = noComments(readFileSync(join(SRC, 'lib/cart.ts'), 'utf8'));
    expect(cart).toMatch(/addItem:\s*\(id,\s*qty\s*=\s*1,\s*pack\s*=\s*1\)/);
  });
});

describe('Buy it again is browse-only', () => {
  const file = join(SRC, 'components/BuyItAgain.tsx');
  const code = noComments(readFileSync(file, 'utf8'));

  it('🔴 renders no add-to-cart control', () => {
    // The tile cannot know which size the customer wants, so it must not pick
    // one. Pinned on the ABSENCE of the control rather than on one label, so a
    // reworded button ("Quick add", "+ Cart") fails too.
    expect(code).not.toMatch(/Add to cart|Quick add|✓ Added/);
    expect(code).not.toMatch(/onClick=\{\(\)\s*=>\s*add\(/);
  });

  it('sends the customer to the product page instead', () => {
    expect(code).toMatch(/View details/);
    expect(code).toMatch(/aria-label=\{`View details for \$\{p\.name\}`\}/);
  });

  it('🔴 keeps the whole-order reorder, which carries its own packs', () => {
    // This one is correct and must survive the removal: it replays stored
    // order lines, so it reorders the sizes that were really bought.
    expect(code).toMatch(/addItem\(it\.id,\s*it\.qty\s*\|\|\s*1,\s*it\.pack\s*\|\|\s*1\)/);
  });

  it('shows the sale price, not the raw column', () => {
    // `p.price` is pre-sale, so the tile would advertise a figure the buy
    // screen does not honour.
    expect(code).toMatch(/unitPrice\(p\)\.toFixed\(2\)/);
    expect(code).not.toMatch(/\$\{p\.price\.toFixed/);
  });
});

describe('the catalogue fact this cost money on', () => {
  it('🔴 the 81% powder sells no 0.1 g size', () => {
    // The reported order carried `pack: 1` for this product. If a 1 rung is
    // ever added deliberately, this fails and should be re-read rather than
    // deleted — it is the fact that made a defaulted pack expensive.
    const p = PRODUCTS.find(x => x.id === 'powder-7oh-81');
    expect(p, 'powder-7oh-81 is missing from the catalogue').toBeTruthy();
    const qtys = Object.keys(p!.packPrices ?? {}).map(Number).sort((a, b) => a - b);
    expect(qtys.length, 'no pack ladder at all').toBeGreaterThan(0);
    expect(qtys).not.toContain(1);
    expect(qtys[0]).toBe(5); // 0.5 g, which is what its own copy promises
  });

  it('its copy and its ladder agree', () => {
    const p = PRODUCTS.find(x => x.id === 'powder-7oh-81')!;
    expect(p.count).toMatch(/from 0\.5 g/);
  });
});
