import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NAV_LINKS, MORE_LINKS, SHEET_LINKS, BOTTOM_NAV_HREFS } from './nav';

// The mobile menu sheet hides whatever the tab bar already carries. That is a
// list of strings compared against another component's JSX, so it goes stale
// silently: move a tab and the sheet either repeats it or drops a destination
// with no way to reach it. Neither shows up as an error anywhere.

const bottomNav = readFileSync(
  path.join(process.cwd(), 'src', 'components', 'BottomNav.tsx'),
  'utf8',
);

/** Every href on a `.bn-tab` link in BottomNav, in source order. */
function tabHrefs(): string[] {
  // Comments first: the file explains the design at length and mentions paths in
  // prose ("/shop already opens with a search field"), which would otherwise be
  // read as tabs.
  const code = bottomNav.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [...code.matchAll(/<Link\s+href="([^"]+)"\s+className="bn-tab"/g)].map(m => m[1]);
}

describe('mobile navigation', () => {
  it('lists exactly the tab bar\'s destinations in BOTTOM_NAV_HREFS', () => {
    // The check that matters. If a tab is added, renamed or removed and this
    // list isn't updated, the sheet's filter is wrong in one of two ways and
    // both look fine on screen until someone goes looking for a missing page.
    expect(tabHrefs().sort()).toEqual([...BOTTOM_NAV_HREFS].sort());
  });

  it('finds the tabs at all', () => {
    // Guards the regex above: a refactor of BottomNav's markup that stopped
    // matching would make the test pass by finding nothing on both sides.
    expect(tabHrefs().length).toBeGreaterThanOrEqual(3);
  });

  it('keeps the tab bar\'s destinations out of the menu sheet', () => {
    for (const href of BOTTOM_NAV_HREFS) {
      expect(SHEET_LINKS.map(l => l.href), href).not.toContain(href);
    }
  });

  it('drops nothing else from the sheet', () => {
    // The sheet is the ONLY way to reach the secondary pages on a phone, so a
    // filter that removed one too many would strand it.
    const expected = [...NAV_LINKS, ...MORE_LINKS]
      .filter(l => !BOTTOM_NAV_HREFS.includes(l.href))
      .map(l => l.href);
    expect(SHEET_LINKS.map(l => l.href)).toEqual(expected);
    expect(SHEET_LINKS.length).toBeGreaterThan(0);
  });

  it('leaves the desktop header whole', () => {
    // Desktop has no tab bar, so nothing there is a duplicate. Shop in
    // particular must stay in the top-level nav.
    expect(NAV_LINKS.map(l => l.href)).toContain('/shop');
  });

  it('has no duplicate hrefs across the two lists', () => {
    const all = [...NAV_LINKS, ...MORE_LINKS].map(l => l.href);
    expect(all.length).toBe(new Set(all).size);
  });

  it('points every link at an absolute path', () => {
    for (const l of [...NAV_LINKS, ...MORE_LINKS]) {
      expect(l.href.startsWith('/'), l.href).toBe(true);
      expect(l.label.trim().length, l.href).toBeGreaterThan(0);
    }
  });
});
