// Product JSON-LD: what Google requires, and where it may appear at all.
//
// 🔴 Google Search Console reported six structured-data issues on 2026-09-14 —
// five Merchant listing, one Product snippet — and every one of them came from
// a single `Product` block on the city landing pages that described a product
// nobody could buy: no price, no image, no SKU, and an `url` pointing at the
// landing page rather than at any product.
//
// 🔑 **The rule these guards encode is not "fill in the fields".** It is that a
// `Product` schema may only describe something the store actually sells, and
// must then carry the fields that make it a real offer. Completing the city
// block instead would have meant inventing a price and an image, and
// structured data that disagrees with the page is how a rich result gets
// pulled and a Merchant listing suspended — silently, because the markup
// validates perfectly while being false. Same rule as the standing ban on
// publishing `products.rating` as `aggregateRating`.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(process.cwd(), 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

/** Comments explain the bug; matching them reports the fix as the fault. */
function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const FILES = walk(SRC).map(f => ({ path: f.slice(SRC.length + 1), body: noComments(readFileSync(f, 'utf8')) }));

/** Files that declare a Product JSON-LD object. */
const productSchemaFiles = FILES.filter(f => /['"]@type['"]:\s*['"]Product['"]/.test(f.body));

describe('Product JSON-LD', () => {
  // 🔴 The whole finding. Before this there were two, and the second described
  // nothing purchasable.
  it('exists in exactly one place — the product page', () => {
    expect(productSchemaFiles.map(f => f.path)).toEqual(['app/product/[id]/layout.tsx']);
  });

  it('is NOT on the city landing pages', () => {
    const city = FILES.find(f => f.path === 'app/cities/[city]/page.tsx')!;
    expect(city.body).not.toMatch(/['"]@type['"]:\s*['"]Product['"]/);
    // The block was removed, not renamed around the guard.
    expect(city.body).not.toMatch(/productSchema/);
  });

  // ⚠️ The FAQPage markup on that page is legitimate — those questions really
  // are on it — so this must not be "the city pages carry no structured data".
  it('leaves the city pages their FAQ schema', () => {
    const city = FILES.find(f => f.path === 'app/cities/[city]/page.tsx')!;
    expect(city.body).toMatch(/['"]@type['"]:\s*['"]FAQPage['"]/);
    expect(city.body).toMatch(/JSON\.stringify\(faqSchema\)/);
  });
});

describe("the product page's offer", () => {
  const layout = FILES.find(f => f.path === 'app/product/[id]/layout.tsx')!.body;

  // 🔴 Two of the six reported issues were this one field. `price` is required
  // for a Merchant listing AND for a Product snippet, and Google reports it
  // twice under different names ("Missing field price" and "Either price or
  // priceSpecification.price should be specified").
  it('states a price', () => {
    expect(layout).toMatch(/price:\s*unitPrice\(p\)\.toFixed\(2\)/);
  });

  // The price a customer is actually charged, so a percentage sale is in it.
  // A structured-data price that disagrees with the page is the suspension risk.
  it('states the SALE price, not the list price', () => {
    expect(layout).toMatch(/unitPrice\(p\)/);
    expect(layout).not.toMatch(/price:\s*p\.price/);
  });

  it('states a currency and an availability', () => {
    expect(layout).toMatch(/priceCurrency:\s*['"]CAD['"]/);
    expect(layout).toMatch(/availability:/);
    expect(layout).toMatch(/schema\.org\/InStock/);
    expect(layout).toMatch(/schema\.org\/OutOfStock/);
  });

  // ⚠️ **`image` is conditional ON PURPOSE and that is not the bug Google
  // found.** Eleven catalogue products carry no photograph, and
  // `absoluteImageUrl` correctly returns nothing for them — so the key is
  // omitted rather than pointed at a stand-in. A borrowed photo asserts
  // something false (the standing rule that stopped the SR17018 tablet being
  // given the 7OH Orange tablet's picture), and a brand plate in a shopping
  // result is a picture of the wrong thing.
  //
  // 🔑 The remedy is **photographs**, which is a content task, not a code one.
  // This asserts the shape stays conditional so nobody "fixes" the warning by
  // inventing an image.
  it('includes an image only when the product has one', () => {
    expect(layout).toMatch(/\.\.\.\(image\s*\?\s*\{\s*image\s*\}\s*:\s*\{\}\)/);
    expect(layout).toMatch(/absoluteImageUrl\(p\.img\)/);
    // Never the OG plate or another product's picture as a stand-in.
    expect(layout).not.toMatch(/image:\s*image\s*\?\?/);
    expect(layout).not.toMatch(/image:.*OG_IMAGE/);
  });

  // 🔴 The standing rule, restated here because this file is where a reader
  // looks when a rich result is missing and the temptation is to add one.
  it('never publishes the seeded marketing rating', () => {
    expect(layout).toMatch(/getReviewAggregate\(/);
    expect(layout).not.toMatch(/ratingValue:\s*p\.rating/);
    expect(layout).not.toMatch(/reviewCount:\s*p\.reviews/);
  });
});

describe('shippingDetails', () => {
  // 🔴 Three of the five Merchant issues were an INCOMPLETE `shippingDetails`:
  // the city block declared `shippingDestination` and neither `shippingRate`
  // nor `deliveryTime`, so Google flagged both as missing on every city page.
  //
  // 🔑 Declaring it and leaving it half-filled is worse than not declaring it,
  // and completing it honestly is not possible here: this store has no flat
  // rate to publish — `FLAT_RATE_FALLBACK` fires only when a carrier cannot be
  // asked, and the real figure comes from the customer's own address at
  // checkout. That is the same reason **no customer-facing page may name a
  // shipping price** (`shippingCopy.test.ts`). So the rule is: if a future
  // `shippingDetails` appears anywhere, it carries a rate and a delivery time
  // or it does not exist.
  const withShipping = FILES.filter(f => /OfferShippingDetails/.test(f.body));

  it('is absent, or complete — never destination-only', () => {
    for (const f of withShipping) {
      expect(f.body, `${f.path} declares shippingDetails with no shippingRate`).toMatch(/shippingRate/);
      expect(f.body, `${f.path} declares shippingDetails with no deliveryTime`).toMatch(/deliveryTime/);
    }
  });

  it('is currently declared nowhere', () => {
    expect(withShipping.map(f => f.path)).toEqual([]);
  });
});
