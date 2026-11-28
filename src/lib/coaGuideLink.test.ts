import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Item 4 of the owner-approved 2026-11-28 brief: every product page links to the
// COA guide. Static, because page.tsx is a client component and this project
// has no DOM test setup.
const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/app/product/[id]/page.tsx'), 'utf8');
const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('product page COA guide link', () => {
  it('points at the guide that exists as a blog route', () => {
    expect(code).toMatch(/const COA_GUIDE_HREF = '\/blog\/how-to-read-coa';/);
    expect(existsSync(join(root, 'src/app/blog/[slug]/page.tsx'))).toBe(true);
  });

  it('is rendered as a real link in two places, both through the constant', () => {
    const links = code.match(/<Link href=\{COA_GUIDE_HREF\}[^>]*>\s*[^<]*COA[^<]*<\/Link>/g) || [];
    expect(links.length).toBe(2);
  });

  it('sits right under the blurb, outside the tabs (so it is in the server HTML)', () => {
    const blurb = code.indexOf('{p.blurb}</p>');
    const link = code.indexOf('<Link href={COA_GUIDE_HREF}', blurb);
    expect(blurb).toBeGreaterThan(-1);
    expect(link).toBeGreaterThan(blurb);
    // Nothing else (in particular no tab gate) between the blurb and the link.
    expect(code.slice(blurb, link)).not.toMatch(/tab ===/);
  });

  it('is also inside the Lab report tab', () => {
    const lab = code.indexOf("tab === 'lab' && (");
    const next = code.indexOf('tab ===', lab + 10);
    expect(lab).toBeGreaterThan(-1);
    expect(code.slice(lab, next === -1 ? undefined : next)).toContain('href={COA_GUIDE_HREF}');
  });
});
