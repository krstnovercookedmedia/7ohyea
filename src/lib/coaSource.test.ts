// A COA button must open a certificate that actually describes the product.
//
// 🔴 The rule, from the testing correction (see the note at the top of
// src/app/page.tsx): the lab work happens to the POWDER, before pressing. So a
// tablet's certificate is its input powder's certificate — and Kyle asked for
// exactly that wiring: "All COA's for 7oh tabs can link to the COA images for
// the 81% powder. SR17018 tablet can link to COA posted for that powder etc."
//
// The failure this guards is quiet and specific: a COA button pointing at a
// certificate for material the product is NOT made from. It would look
// perfectly normal — a real page, a real certificate, the wrong one.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS, EDU, COA_SOURCE, coaSourceFor } from './products';

const byId = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

describe('the COA source map', () => {
  it('🔴 every key and every destination is a real product', () => {
    // A mistyped id on either side is a link into a 404 — and on the key side
    // it is worse, because the product silently keeps the email fallback and
    // looks like it was never mapped.
    for (const [from, to] of Object.entries(COA_SOURCE)) {
      expect(byId[from], `source product ${from}`).toBeTruthy();
      expect(byId[to], `destination product ${to}`).toBeTruthy();
    }
  });

  it('🔴 every destination is a POWDER', () => {
    // The certificate belongs to the input material. A tablet pointing at
    // another tablet would be the original untruth in a new shape.
    for (const [from, to] of Object.entries(COA_SOURCE)) {
      expect(byId[to].cat === 'powder' || /powder/i.test(byId[to].name), `${from} → ${to}`).toBe(true);
    }
  });

  it('🔴 never points a product at itself', () => {
    // A loop: the button reloads the page it is already on, which reads as
    // broken rather than as "there is nothing further to show".
    //
    // Asserted on the DATA, not only through coaSourceFor(). Mutation-checked:
    // deleting the runtime `src !== id` guard passed, because no entry maps to
    // itself today so the guard is never reached — and none of the other
    // assertions would have caught a self-mapping being ADDED, which is the
    // actual risk. The data check catches it; the runtime guard stays as the
    // backstop for a map built somewhere else later.
    for (const [from, to] of Object.entries(COA_SOURCE)) {
      expect(to, `${from} maps to itself`).not.toBe(from);
    }
    for (const id of Object.keys(COA_SOURCE)) expect(coaSourceFor(id)).not.toBe(id);
    // A product that is nobody's source has no link, rather than a loop.
    expect(coaSourceFor('powder-7oh-81')).toBeUndefined();
  });

  it('sends the 7OH tablets to the 81% powder, as asked', () => {
    for (const id of ['berry-cherry-15', 'blue-razz-30', 'orange-50', 'spearmint-80']) {
      expect(coaSourceFor(id), id).toBe('powder-7oh-81');
    }
  });

  it('🔴 sends SR17018 to the SR17018 powder, not to a 7OH one', () => {
    // SR17018 is a different compound. Sending its certificate to a 7OH powder
    // is the same confusion redirects.ts refuses to make when it declines to
    // send the `50mg-sr17018-tablet-orange` slug to /product/orange-50 on the
    // strength of the word "orange".
    expect(coaSourceFor('sr17018-orange-50')).toBe('powder-sr17018-99');
  });

  it('leaves a product with no matching powder unmapped', () => {
    // MGM-15 has no powder in the catalogue. Unmapped keeps the "request it by
    // email" fallback, which is honest; inventing a source would not be.
    expect(coaSourceFor('cherry-30')).toBeUndefined();
  });

  it('returns undefined for anything unknown rather than throwing', () => {
    expect(coaSourceFor('does-not-exist')).toBeUndefined();
    expect(coaSourceFor('')).toBeUndefined();
  });
});

describe('the /learn COA table', () => {
  it('every row names a real product', () => {
    for (const row of EDU.coa) {
      expect(byId[row.id], `${row.batch} → ${row.id}`).toBeTruthy();
    }
  });

  it('lists the strengths Kyle asked for', () => {
    // "Needs 80mg 7oh added as well as 30mg MGM. Could add 50mg SR17018 in
    // there as well."
    const ids = EDU.coa.map(r => r.id);
    for (const id of ['spearmint-80', 'cherry-30', 'sr17018-orange-50']) {
      expect(ids, id).toContain(id);
    }
  });

  it('🔴 the desktop table and the mobile cards link to the same place', () => {
    // They are two separate renderings of one list, and the mobile one is the
    // one nobody checks — ~99% of traffic is mobile, so a divergence here would
    // be invisible to whoever spotted it on a laptop. One helper, used twice.
    const src = read('src/app/learn/page.tsx');
    expect(src.match(/coaHref\(row\.id\)\.href/g)?.length ?? 0).toBe(2);
    expect(src).not.toMatch(/mailto:\$\{SITE\.contactEmail\}\?subject=COA Request`} className/);
  });
});

describe('the alkaloid list on /learn', () => {
  it('names every compound the store sells as a tablet', () => {
    const names = EDU.alkaloids.map(a => a.name.toLowerCase()).join(' | ');
    for (const want of ['7-hydroxymitragynine', 'mgm-15', 'sr17018', 'mitragynine']) {
      expect(names, want).toContain(want);
    }
  });

  it('🔴 lists MGM-15 and SR17018 separately, not folded in with 7OH', () => {
    // They are different compounds, and this is the page whose job is telling
    // people which is which. A reader who takes SR17018 for a kind of 7OH has
    // been misled by the page that exists to prevent exactly that.
    const seven = EDU.alkaloids.find(a => /7-hydroxy/i.test(a.name))!;
    expect(seven.role).not.toMatch(/sr17018|mgm/i);
    expect(EDU.alkaloids.filter(a => /sr17018/i.test(a.name))).toHaveLength(1);
    expect(EDU.alkaloids.filter(a => /mgm/i.test(a.name))).toHaveLength(1);
  });

  it('quotes the top 7OH strength the store actually sells', () => {
    // It said "up to 50 mg" while an 80 mg tablet was on the shelf.
    const seven = EDU.alkaloids.find(a => /7-hydroxy/i.test(a.name))!;
    const top = Math.max(...PRODUCTS
      .filter(p => p.cat === 'tab7oh')
      .map(p => Number((p.mg || '').match(/(\d+)\s*mg/)?.[1] ?? 0)));
    expect(top).toBeGreaterThan(0);
    expect(seven.pct).toContain(String(top));
  });
});

describe('the product page shows where its certificate comes from', () => {
  const src = read('src/app/product/[id]/page.tsx');

  it('resolves the source against the LIVE catalogue', () => {
    // Not the static list: a powder switched off in /admin must not be linked
    // to, or the button lands on "This product isn't available".
    expect(src).toMatch(/products\.find\(x => x\.id === coaSourceId\)/);
  });

  it('opens the Lab report tab when the URL says #lab', () => {
    // /learn's COA buttons link to /product/<powder>#lab. Landing on Reviews
    // after clicking a button labelled COA reads as a broken link.
    expect(src).toMatch(/window\.location\.hash/);
    expect(src).toMatch(/'about', 'lab', 'dosing', 'reviews'/);
  });
});
