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

const footer = readFileSync(
  path.join(process.cwd(), 'src', 'components', 'Footer.tsx'),
  'utf8',
);

const header = readFileSync(
  path.join(process.cwd(), 'src', 'components', 'Header.tsx'),
  'utf8',
);

/**
 * Every destination the footer links to.
 *
 * Two shapes, and both are needed: most rows are `{ href: '/shop', label: … }`
 * object literals fed to a `.map()`, while the bottom bar writes
 * `<Link href="/terms">` directly. Matching only the JSX attribute form finds
 * three links in a footer that has twenty.
 */
function footerHrefs(): string[] {
  return [...footer.matchAll(/href(?:=|:)\s*(?:"([^"]+)"|'([^']+)')/g)]
    .map(m => m[1] ?? m[2]);
}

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
});

describe('desktop navigation', () => {
  // The header's "More" dropdown was removed; the footer is now the only way to
  // reach MORE_LINKS with a mouse. That makes Footer.tsx load-bearing in a way
  // nothing else checks: delete a row from it and the page is still built,
  // still routed, still in the sitemap, and unreachable by clicking.
  it('reaches every secondary page from the footer', () => {
    const hrefs = footerHrefs();
    for (const l of MORE_LINKS) {
      expect(hrefs, `${l.href} is not linked from the footer`).toContain(l.href);
    }
  });

  it('finds the footer\'s links at all', () => {
    // Guards the regex: a Footer refactor that stopped matching would make the
    // test above pass by comparing MORE_LINKS against an empty list — except
    // `toContain` fails on empty, so this is really guarding the reverse, that a
    // change in quoting style doesn't silently halve what's checked.
    expect(footerHrefs().length).toBeGreaterThanOrEqual(14);
  });

  it('does not render the More dropdown in the header', () => {
    // If it comes back, the two surfaces both list MORE_LINKS again and the
    // footer test above stops being the thing keeping those pages reachable —
    // fine in itself, but the comment in Header.tsx explaining why it went
    // would then be describing code that exists. Fail loudly instead.
    // Comments stripped first: Header.tsx explains at length why the dropdown
    // went, and names MORE_LINKS in doing so. Prose about the removal is not the
    // removal being undone.
    const code = header.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/MORE_LINKS/);
  });
});

describe('navigation link hygiene', () => {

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
