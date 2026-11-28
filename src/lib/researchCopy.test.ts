// The research-use-only copy on `/` and `/shop` (owner-approved 2026-11-28 brief).
//
// 🔴 Before this file NOTHING pinned that copy: pasting "analgesic and sedative
// effects on opioid receptors" back into /shop, or putting the
// `site_content.home_headline` fetch back on the home H1, passed the whole
// suite (mutation-checked 2026-11-28). The guards in testingCopy.test.ts are
// about TESTING claims, not effects or dosing, so they could not see either.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

/** Comments here explain the removed wording by quoting it, so every check
 *  reads the comment-stripped source — the `noComments()` rule this repo keeps
 *  relearning. The line-comment pattern skips `https://`. */
const code = (s: string) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

const home = read('../app/page.tsx');
const shop = read('../app/shop/page.tsx');
const shopLayout = read('../app/shop/layout.tsx');

// Effects, health and dosing language a research-use-only store may not use.
const BANNED = /analgesic|sedative|\bmood|pain[- ]reliev|opioid|dosage|\bdos(e|es|ing)\b/i;

describe('research-use-only copy', () => {
  for (const [name, src] of [['/', home], ['/shop', shop], ['/shop layout', shopLayout]] as const) {
    it(`${name} makes no effects, health or dosing claim`, () => {
      expect(code(src)).not.toMatch(BANNED);
    });
  }

  it('the home H1 is the approved code constant', () => {
    expect(code(home)).toContain(
      "const headline = 'Buy 7OH and MGM-15 tablets in Canada.\\nLab-tested, pressed in BC.';",
    );
  });

  it('the home H1 can no longer be overridden by a stale site_content row', () => {
    // The standing site_content trap: a live `home_headline` row would put the
    // old "clinical research" headline straight back with nothing in a diff.
    expect(code(home)).not.toMatch(/home_headline/);
    expect(code(home)).not.toMatch(/setHeadline/);
  });

  it('/shop carries the renamed headings, not the old ones', () => {
    const c = code(shop);
    expect(c).toContain('7OH Tablets for Laboratory Research in Canada');
    expect(c).toContain('Handling and laboratory use');
    expect(c).toContain('Testing and verification');
    expect(c).not.toMatch(/Clinical Research|Dosage Guide|Effects Canada/);
  });
});
