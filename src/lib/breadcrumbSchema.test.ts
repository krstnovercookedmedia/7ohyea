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
    // "less shipping" on /shipping: the customer pays the return postage.
    expect(p.returnFees).toBe('https://schema.org/ReturnShippingFees');
    expect(String(p.merchantReturnLink)).toMatch(/\/shipping$/);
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
