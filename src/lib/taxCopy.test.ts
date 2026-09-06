// What the site says about tax has to match what checkout does.
//
// 🔴 This exists because of the free-shipping episode. The SEO content package
// promised "free shipping on orders over $300" in 13 places while no such rule
// existed anywhere in the code, and it survived for months because prose and
// pricing live in different files and nothing connected them.
//
// The tax claim has exactly the same shape and higher stakes: the client asked
// for BOTH "add 'tax included' to the banner" and "add GST 5% and PST 7% at
// checkout", which are opposite promises. He chose "tax calculated at
// checkout" (2026-09-06), so these guard that decision — the copy must say
// tax is ADDED, must not claim it is included, and must not name a rate.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { TAX_NOTE, PROVINCE_TAX, calcTax } from './tax';

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(full) && !full.includes('.test.')) out.push(full);
  }
  return out;
}

// Comments are stripped first. This file's own prose quotes the wording it
// forbids, and so do the notes in tax.ts — matching raw text would report the
// explanation as the bug. Same guard as cron.test.ts and shippingCopy.test.ts.
const strip = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const FILES = walk(join(process.cwd(), 'src'))
  // /admin is staff-only, and the chat/email templates quote province rates
  // legitimately when answering about a specific order.
  .filter(f => !f.includes('/admin/'))
  .map(f => ({ f, src: strip(readFileSync(f, 'utf8')) }));

describe('the tax promise', () => {
  it('is one string, not a phrase retyped per page', () => {
    expect(TAX_NOTE).toBe('Tax calculated at checkout');
  });

  it('🔴 no customer-facing page claims tax is INCLUDED', () => {
    // The opposite of what the store does. If this ever needs to be true, it
    // is not a copy change: every price has to be rebased upward first or the
    // store absorbs 12% of its own revenue, and it can only hold for one
    // province since the rate differs across Canada.
    const bad = FILES
      .filter(({ src }) => /tax(es)?\s+(are\s+|is\s+)?included|incl\.?\s*tax|including\s+tax|price[s]?\s+include[s]?\s+tax/i.test(src))
      .map(({ f }) => f);
    expect(bad).toEqual([]);
  });

  it('🔴 no customer-facing page quotes a tax rate beside a price claim', () => {
    // "12% tax at checkout" is right for BC and wrong for the ten provinces
    // with a different rate — including Ontario at 13% and Quebec at 14.975%,
    // where the customer would be undercharged on the page and surprised at
    // checkout. The rate belongs to the province, so only the cart, which
    // knows one, may name it.
    const bad = FILES
      .filter(({ f }) => !f.endsWith('/cart/page.tsx') && !f.endsWith('/lib/tax.ts'))
      .filter(({ src }) => /\d+(\.\d+)?\s*%\s*(sales\s+)?(tax|gst|pst|hst|qst)/i.test(src))
      .map(({ f }) => f);
    expect(bad).toEqual([]);
  });

  it('says it where the client asked and where a customer reads it', () => {
    // The banner because the client asked for it; the product page because the
    // banner is aria-hidden and moving, so it is reinforcement rather than the
    // disclosure. Named individually — a per-element rule is not reliably
    // greppable, the same limitation storeCopy.test.ts documents.
    // 🔴 Import lines are stripped before looking, and that is not fussiness:
    // mutation-checked, deleting the banner's usage left `import { TAX_NOTE }`
    // behind and a plain `.includes` passed happily. A test that a file merely
    // imports something proves nothing about whether it renders it.
    const uses = (path: string) => {
      const src = FILES.find(({ f }) => f.endsWith(path))?.src;
      if (!src) return false;
      return src.replace(/^\s*import\s[\s\S]*?from\s+'[^']*';?$/gm, '').includes('TAX_NOTE');
    };
    expect(uses('src/app/page.tsx'), 'home banner').toBe(true);
    expect(uses('src/app/product/[id]/page.tsx'), 'product page').toBe(true);
  });

  it('the cart already promises the same thing before an address is entered', () => {
    const cart = FILES.find(({ f }) => f.endsWith('/cart/page.tsx'))!.src;
    expect(cart).toMatch(/Tax[\s\S]{0,220}Calculated at checkout/);
  });

  it('🔴 and the promise is TRUE — tax is added, never zero', () => {
    // The copy is only honest while the code actually charges it. Every
    // province must return a positive rate, or a page saying "calculated at
    // checkout" would be describing a step that quietly does nothing.
    for (const [code, { rate }] of Object.entries(PROVINCE_TAX)) {
      expect(rate, code).toBeGreaterThan(0);
      expect(calcTax(100, code).amount, code).toBeGreaterThan(0);
    }
    // An unknown or blank province falls back to BC rather than to no tax.
    expect(calcTax(100, '').amount).toBeGreaterThan(0);
    expect(calcTax(100, 'ZZ').amount).toBeGreaterThan(0);
  });

  it('the note itself names no figure', () => {
    expect(TAX_NOTE).not.toMatch(/\d/);
  });
});
