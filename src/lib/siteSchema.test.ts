// Site-wide JSON-LD: what it must say, and what it must never say.
//
// 🔴 These guards are not about schema.org being well-formed — a validator
// already does that, and every payload this repo has been offered validated
// perfectly while being false. They are about the markup agreeing with the
// pages it describes: no price, no stock state, no shipping rate, no testing
// claim and no legal entity, because each of those is either stated correctly
// somewhere else or is not ours to state at all.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE } from '@/config/site';
import { organizationSchema, webSiteSchema, siteGraph, shopCollectionSchema, ORG_ID, SITE_ID } from './siteSchema';

const SRC = join(process.cwd(), 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');

/** Comments explain the bug; matching them reports the fix as the fault. */
function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const lib = noComments(read('lib/siteSchema.ts'));
const rootLayout = noComments(read('app/layout.tsx'));
const shopLayout = noComments(read('app/shop/layout.tsx'));

/** Everything this file can actually emit, as one string to sweep. */
const emitted = JSON.stringify([
  siteGraph(),
  shopCollectionSchema([{ id: 'orange-50', name: '50 mg 7OH Tablet - Orange' }]),
]);

describe('the sitewide graph', () => {
  it('declares an Organization and a WebSite and nothing else', () => {
    const graph = siteGraph()['@graph'] as { '@type': string }[];
    expect(graph.map(n => n['@type'])).toEqual(['Organization', 'WebSite']);
  });

  // 🔑 The property that makes rendering this on ~130 pages correct rather
  // than a hundred duplicate organisations. Drop the `@id`s and every page
  // declares a separate, identically-named entity.
  it('anchors both nodes on a stable @id so repetition collapses', () => {
    expect(organizationSchema()['@id']).toBe(ORG_ID);
    expect(webSiteSchema()['@id']).toBe(SITE_ID);
    expect(ORG_ID).not.toBe(SITE_ID);
    expect(ORG_ID).toMatch(/^https:\/\/7ohyea\.ca\/#/);
  });

  it('references the organization rather than restating it', () => {
    expect(webSiteSchema().publisher).toEqual({ '@id': ORG_ID });
  });

  // 🔴 `/shop` holds its search in component state and reads no query
  // parameter, so a sitelinks SearchAction would hand Google a URL template
  // that silently resolves to the unfiltered shop. Same class of claim as an
  // invented SKU.
  it('promises no search endpoint the site does not have', () => {
    expect(emitted).not.toMatch(/potentialAction/);
    expect(emitted).not.toMatch(/SearchAction/);
    expect(emitted).not.toMatch(/search_term_string/);
  });
});

describe('what it must never publish', () => {
  // 🔴 The whole refusal, in one assertion. Every suggested payload this repo
  // has been handed carried these, for products that are switched off.
  it('states no product, price, stock or part number', () => {
    for (const banned of [
      '"@type":"Product"',
      '"@type":"Offer"',
      'priceCurrency',
      'availability',
      'InStock',
      'sku',
      'mpn',
      'gtin',
      'offers',
    ]) {
      expect(emitted, `site schema must not carry ${banned}`).not.toContain(banned);
    }
  });

  // 🔴 No page here may name a shipping price: the real figure comes from the
  // customer's address at checkout, and `FLAT_RATE_FALLBACK` fires only when a
  // carrier cannot be asked. `shippingCopy.test.ts` enforces that in prose;
  // structured data is prose a machine reads.
  it('names no shipping rate or delivery estimate', () => {
    expect(emitted).not.toMatch(/shippingRate/);
    expect(emitted).not.toMatch(/OfferShippingDetails/);
    expect(emitted).not.toMatch(/deliveryTime/);
    expect(lib).not.toMatch(/shippingRate/);
  });

  // 🔴 Only the POWDERS are third-party tested and no COA is published; every
  // suggested payload asserted otherwise. `testingCopy.test.ts` sweeps page
  // copy and its patterns do not reach a JSON-LD property name, which is
  // precisely how two of these survived an earlier sweep.
  it('makes no testing or certificate claim', () => {
    for (const banned of [/lab.?tested/i, /certificate of analysis/i, /\bCOA\b/, /alkaloid content/i, /pharmaceutical/i, /GMP/, /Health Canada/i]) {
      expect(emitted, `site schema must not claim ${banned}`).not.toMatch(banned);
    }
  });

  // 🔴 `billingName.test.ts` keeps the legal entity off every crawlable page —
  // a customer's search for it returned this storefront, which is why it was
  // stripped. A `legalName` here would put it back on all of them at once, in
  // a field built to be machine-read.
  it('never names the legal entity', () => {
    expect(emitted).not.toMatch(/Ember\s*Peaks/i);
    expect(emitted).not.toMatch(/B\.?C\.? LTD/i);
    expect(lib).not.toMatch(/legalName/);
  });

  // ⚠️ `etransferEmail` is a bank auto-deposit address, not an inbox, and it
  // contains the billing entity. It is confined to `/cart`, `/account`, the
  // API and `lib` for that reason.
  it('publishes the contact address, never the payment one', () => {
    expect(emitted).toContain(SITE.contactEmail);
    expect(emitted).not.toContain(SITE.etransferEmail);
    expect(lib).toMatch(/SITE\.contactEmail/);
    expect(lib).not.toMatch(/SITE\.etransferEmail/);
  });

  // A relative URL in structured data is silently dropped, so a logo or a
  // product link written as `/logo…` is markup that quietly carries nothing.
  it('states absolute URLs', () => {
    const urls = [...emitted.matchAll(/"(?:url|image)":"([^"]+)"/g)].map(m => m[1]);
    expect(urls.length).toBeGreaterThan(3);
    for (const u of urls) expect(u, u).toMatch(/^https:\/\//);
  });

  // ⚠️ Every handle in SITE.social is empty today. A guessed profile URL tells
  // Google this brand is somebody else.
  it('claims no social profile while none is configured', () => {
    expect(Object.values(SITE.social).every(v => v === '')).toBe(true);
    expect(emitted).not.toMatch(/sameAs/);
  });
});

describe('the /shop collection', () => {
  const sample = [
    { id: 'orange-50', name: '50 mg 7OH Tablet - Orange' },
    { id: 'cherry-30', name: '30 mg MGM-15 Tablet - Cherry' },
  ];

  it('lists each product once, in order, by its own URL', () => {
    const list = shopCollectionSchema(sample).mainEntity as { itemListElement: { position: number; url: string; name: string }[]; numberOfItems: number };
    expect(list.numberOfItems).toBe(2);
    expect(list.itemListElement.map(i => i.position)).toEqual([1, 2]);
    expect(list.itemListElement[0].url).toBe('https://7ohyea.ca/product/orange-50');
    expect(list.itemListElement[1].name).toBe('30 mg MGM-15 Tablet - Cherry');
  });

  // 🔴 A ListItem carrying an offer is the catalogue restated in a second
  // place, able to disagree with the product page that already states it.
  it('carries no offer on a list entry', () => {
    const json = JSON.stringify(shopCollectionSchema(sample));
    expect(json).not.toMatch(/price/i);
    expect(json).not.toMatch(/"@type":"Product"/);
  });

  // 🔴 The empty-vs-broken rule. An `itemListElement: []` states that the shop
  // sells nothing — a confident lie on the one morning the database is down.
  it('omits the list entirely rather than publishing one of length zero', () => {
    const empty = shopCollectionSchema([]);
    expect(empty.mainEntity).toBeUndefined();
    expect(JSON.stringify(empty)).not.toMatch(/itemListElement/);
    // Still a typed page, so /shop is never back to carrying nothing at all.
    expect(empty['@type']).toBe('CollectionPage');
  });

  it('belongs to the site rather than declaring a second one', () => {
    expect(shopCollectionSchema(sample).isPartOf).toEqual({ '@id': SITE_ID });
  });
});

describe('the markup actually reaches the HTML', () => {
  // 🔴 Without this the whole change is inert and nothing fails — the shape of
  // silence this repo keeps paying for. A static guard fails the build instead
  // of a crawler reporting the same finding for a fourth time.
  it('is rendered by the root layout, on the server', () => {
    expect(rootLayout).toMatch(/import \{ siteGraph \} from '@\/lib\/siteSchema'/);
    expect(rootLayout).toMatch(/type="application\/ld\+json"/);
    expect(rootLayout).toMatch(/JSON\.stringify\(siteGraph\(\)\)/);
    // A client directive here would mean the block only exists after
    // hydration — which is how the product page's own JSON-LD was invisible to
    // every non-JS crawler before it was moved into a layout.
    expect(rootLayout).not.toMatch(/'use client'/);
  });

  it('is rendered by the shop layout, from the live catalogue', () => {
    expect(shopLayout).toMatch(/type="application\/ld\+json"/);
    expect(shopLayout).toMatch(/shopCollectionSchema\(/);
    // 🔴 The list must be DERIVED. A literal array here would start accurate
    // and go stale, which is the product/redirect drift this project has now
    // had three times in a month.
    expect(shopLayout).toMatch(/await getProducts\(\)/);
    expect(shopLayout).toMatch(/products\.map\(/);
    expect(shopLayout).not.toMatch(/'use client'/);
  });
});
