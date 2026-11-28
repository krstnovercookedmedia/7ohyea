import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 🔴 Owner, 2026-11-28: remove "Request PDF", the "How to read our COAs" /
// "View the COA guide" links, and label the first lab-report row "Active
// ingredient" instead of naming the compound. The COA is already in every
// product's image carousel, so these pointed people away from it.
//
// This file used to ASSERT the guide links existed; it was rewritten in the
// same change that removed them, so it now guards that they stay gone. The
// blog article itself (/blog/how-to-read-coa) is untouched — only the links
// to it from the storefront and emails are removed.
const root = join(__dirname, '..', '..');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
const read = (f: string) => strip(readFileSync(join(root, f), 'utf8'));
const product = read('src/app/product/[id]/page.tsx');

const SURFACES = [
  'src/app/product/[id]/page.tsx',
  'src/app/7oh-tablets/page.tsx',
  'src/app/mgm-15/page.tsx',
  'src/app/shop/page.tsx',
  'src/app/learn/page.tsx',
  'src/lib/restockAlert.ts',
  'src/lib/subscribeEmail.ts',
  'src/lib/campaignTemplates.ts',
  'src/lib/emailTemplates.ts',
];

describe('COA guide links and Request PDF are gone', () => {
  it.each(SURFACES)('%s links to no COA guide', f => {
    const code = read(f);
    expect(code).not.toMatch(/how-to-read-coa/);
    expect(code).not.toMatch(/COA guide|read our COAs|guide to reading a COA|COA checklist/i);
  });

  it.each(SURFACES)('%s offers no "Request PDF"', f => {
    expect(read(f)).not.toMatch(/Request PDF|COA PDF|in the PDF/i);
  });

  it('the product page has no COA guide constant left', () => {
    expect(product).not.toMatch(/COA_GUIDE/);
  });
});

describe('lab report row label', () => {
  it('reads "Active ingredient", not the compound name', () => {
    const lab = product.indexOf("tab === 'lab' && (");
    expect(lab).toBeGreaterThan(-1);
    const block = product.slice(lab, product.indexOf('.map(([k, val])', lab));
    expect(block).toMatch(/\['Active ingredient', p\.mg \+ ' per tablet, as formulated'\]/);
    expect(block).not.toMatch(/\['7-hydroxymitragynine'/);
  });

  it('keeps the other rows', () => {
    expect(product).toMatch(/\['Purity of the input powder', p\.purity\]/);
    expect(product).toMatch(/\['Heavy metals', 'Below limit'\]/);
  });
});
