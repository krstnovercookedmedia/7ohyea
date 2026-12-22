import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { breadcrumbSchema, merchantReturnPolicy, RETURN_DAYS } from './siteSchema';

/**
 * Structured data added after the Dec 2026 SEO audit: BreadcrumbList on product,
 * article and city pages, and a MerchantReturnPolicy on every product offer.
 *
 * 🔴 The return policy is a claim Google shows in shopping results, so it must
 * say what /shipping says. If the window on that page changes, RETURN_DAYS
 * changes in the same edit or this file fails.
 */
const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('breadcrumbSchema', () => {
  it('numbers positions from 1 and resolves every item to an absolute URL', () => {
    const b = breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Shop', path: '/shop' },
      { name: 'Product', path: '/product/x' },
    ]) as { '@type': string; itemListElement: { position: number; item: string; name: string }[] };
    expect(b['@type']).toBe('BreadcrumbList');
    expect(b.itemListElement.map(i => i.position)).toEqual([1, 2, 3]);
    for (const i of b.itemListElement) expect(i.item).toMatch(/^https:\/\//);
    expect(b.itemListElement[2].name).toBe('Product');
  });

  it('is rendered on the product, article and city pages', () => {
    for (const p of ['app/product/[id]/layout.tsx', 'app/blog/[slug]/page.tsx', 'app/cities/[city]/page.tsx']) {
      expect(noComments(read(p)), p).toMatch(/JSON\.stringify\(breadcrumbSchema\(/);
    }
  });
});

describe('merchantReturnPolicy', () => {
  it('matches the window /shipping states', () => {
    const shipping = read('app/shipping/page.tsx');
    expect(shipping).toMatch(new RegExp(`returned within ${RETURN_DAYS} days`));
    const p = merchantReturnPolicy() as Record<string, unknown>;
    expect(p.merchantReturnDays).toBe(RETURN_DAYS);
    expect(p.applicableCountry).toBe('CA');
    expect(String(p.merchantReturnLink)).toMatch(/\/shipping$/);
  });

  /**
   * 🔴 The store charges NO return fee. The customer mails the item back with
   * their own carrier, so what it costs them is decided by their address and
   * their choice of service — there is no figure this repo could state.
   *
   * This shipped as ReturnShippingFees until 2026-12-22, which is the enum for
   * a fee THE MERCHANT levies, and Google answered with a Search Console
   * warning asking for `returnShippingFeesAmount`: the price of a fee we do not
   * charge. Both halves below exist so neither way of silencing that warning
   * can come back — reverting the enum, or inventing the number.
   */
  it('never names a return fee amount, and so never claims a merchant-charged fee', () => {
    const p = merchantReturnPolicy() as Record<string, unknown>;

    // Inventing a figure is the tempting fix and the forbidden one: it is a
    // shipping price, which no surface here may name, in a machine-readable
    // claim Google shows in shopping results.
    expect(
      'returnShippingFeesAmount' in p,
      'the store charges no return fee, so there is no amount to state',
    ).toBe(false);

    // Google requires the amount whenever returnFees is ReturnShippingFees, so
    // with no amount that value cannot be used. ReturnFeesCustomerResponsibility
    // is the one that means "the buyer handles and pays for return shipping".
    expect(p.returnFees).not.toBe('https://schema.org/ReturnShippingFees');
    expect(p.returnFees).toBe('https://schema.org/ReturnFeesCustomerResponsibility');
  });

  it('is attached to the product offer', () => {
    expect(noComments(read('app/product/[id]/layout.tsx'))).toMatch(/hasMerchantReturnPolicy:\s*merchantReturnPolicy\(\)/);
  });
});

describe('article author', () => {
  it('names the organisation by its @id, so it joins the sitewide graph', () => {
    const page = noComments(read('app/blog/[slug]/page.tsx'));
    expect(page).toMatch(/author:\s*\{[^}]*'@id':\s*ORG_ID/);
    // Still no invented publish date on imported posts.
    expect(page).not.toMatch(/datePublished/);
  });
});
