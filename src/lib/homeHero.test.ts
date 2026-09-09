// The home page hero, and the heading that used to live in it.
//
// ~99% of the traffic is a phone, so the mobile running order below is the one
// that matters; the heading rules cover both breakpoints.
//
// 🔴 The bug this file exists for: the mobile running order was written as
// `:nth-child(n)` selectors, and the numbering went stale the moment the eyebrow
// above the countdown was deleted. Every selector then addressed the element
// after the one its comment named — so the headline, meant to sit below the
// photo, rendered third, at the top of the screen. Nothing errored, no test
// failed, and the page just quietly reordered itself until a client screenshot
// caught it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
const globals = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
/** JSX comments and CSS comments both carry prose about the bugs below. */
const code = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

/** The mobile block of globals.css, where the hero order is set.
 *  To the END of the media query, not a fixed character budget — a 1400-char
 *  window silently stopped short of the rules added later, and a test that
 *  cannot see the rule it checks passes by finding nothing. */
const mobile = (() => {
  const at = globals.indexOf('.hero-banner .grid-hero > div:first-child { display: flex;');
  if (at < 0) return '';
  const end = globals.indexOf('\n}\n', at);
  return globals.slice(at, end < 0 ? undefined : end);
})();

describe('the mobile hero order', () => {
  it('is set from classes, never from :nth-child', () => {
    // A positional selector is correct exactly until someone adds or removes a
    // row, and it fails silently when they do.
    expect(code(mobile)).not.toMatch(/:nth-child/);
    for (const cls of ['.hero-row-timer', '.hero-row-express', '.hero-row-cta', '.hero-photo-mobile']) {
      expect(mobile, cls).toMatch(new RegExp(`\\${cls}\\s*\\{ order: \\d`));
    }
  });

  it('runs countdown → express → button → photo', () => {
    // The order the client asked for, and the order the fade below depends on:
    // the photo's top dissolves into the background right under the button, so
    // anything landing between the two would sit on the dissolve.
    // The stats are NOT in this list any more — they are positioned over the
    // photo (see below), so their `order` no longer decides anything.
    const order = (cls: string) => Number(mobile.match(new RegExp(`\\${cls}\\s*\\{ order: (\\d)`))?.[1]);
    expect(order('.hero-row-timer')).toBeLessThan(order('.hero-row-express'));
    expect(order('.hero-row-express')).toBeLessThan(order('.hero-row-cta'));
    expect(order('.hero-row-cta')).toBeLessThan(order('.hero-photo-mobile'));
  });

  it('every ordered class exists in the page', () => {
    // An order on a class nothing renders is a rule that does nothing, which is
    // the same silent shape as the numbering bug.
    for (const cls of ['hero-row-logo', 'hero-row-timer', 'hero-row-express', 'hero-row-cta']) {
      expect(page, cls).toContain(`className="${cls}`);
    }
  });

  it('has no order set for a hero row that no longer exists', () => {
    // The headline row is gone from the hero at both breakpoints. A leftover
    // `.hero-row-h1 { order: … }` would be a rule addressing nothing, which is
    // how the next reader concludes the headline is still meant to be there.
    expect(globals).not.toContain('hero-row-h1');
    expect(page).not.toContain('hero-row-h1');
  });

  it('🔴 gives the express row an explicit order', () => {
    // A flex child with no `order` defaults to 0, which is LESS than the logo's
    // 1 — so the express line rendered ABOVE the dispatch timer, at the very top
    // of the phone screen. An unordered child in an ordered column is not
    // "wherever it was written", it is first.
    expect(mobile).toMatch(/\.hero-row-express\s+\{ order: \d/);
    const order = (cls: string) => Number(mobile.match(new RegExp(`\\${cls}\\s*\\{ order: (\\d)`))?.[1]);
    expect(order('.hero-row-timer')).toBeLessThan(order('.hero-row-express'));
    expect(order('.hero-row-express')).toBeLessThan(order('.hero-row-cta'));
  });

  it('🔴 puts the stats OVER the photo, not above it in the flow', () => {
    // The express line takes the stats' old slot, so the stats move onto the
    // dark bottom of the photo — out of the flow, which is what keeps the swap
    // free. Measured at -1px net across 320-430 (measure-hero-swap.js).
    //
    // The column must be `position: relative` or the absolute stats escape to
    // the page and land somewhere unrelated, and `bottom: 0` only means "the
    // bottom of the photo" while the photo is the LAST item in the order.
    expect(mobile).toMatch(/\.hero-stats\s+\{ position: absolute; bottom: 0/);
    expect(mobile).toMatch(/grid-hero > div:first-child \{ position: relative; \}/);
    const order = (cls: string) => Number(mobile.match(new RegExp(`\\${cls}\\s*\\{ order: (\\d)`))?.[1]);
    expect(order('.hero-photo-mobile'), 'the photo must be last, or bottom:0 lands on whatever is')
      .toBeGreaterThan(order('.hero-row-cta'));
  });

  it('🔴 promises no delivery time in the express line', () => {
    // The ask was "express 1-2 day shipping, most of Canada". Dispatch is from
    // Nanaimo: Xpresspost is 1-2 business days inside BC and 3-5 to Ontario,
    // Quebec and the Maritimes — about 61% of the population — so that claim is
    // backwards, not merely rounded. The same claim was on the old site and in
    // the chat rows and had to be stripped twice; the honest version points at
    // the carrier's own estimate at checkout.
    const block = page.slice(page.indexOf('hero-express'), page.indexOf('hero-photo-mobile'));
    expect(block).not.toMatch(/\d\s*[-–]\s*\d\s*(?:business\s*)?day/i);
    expect(block).not.toMatch(/overnight|next[- ]day|guaranteed/i);
    expect(block).toMatch(/checkout/i);
  });

  it('🔴 leaves air above the Shop button at EVERY width', () => {
    // "Spacing between the 'shop catalog' button and text just above it is a bit
    // tight" (phone), then "desktop site: the button is too close". The second
    // was the same rule missing outside the media query: for a while the only
    // margin-top lived in the mobile block, so on a desktop the button sat flush
    // against the panel above it. A spacing rule that exists only inside a media
    // query is a spacing rule the other breakpoint does not have.
    const base = globals.slice(0, globals.indexOf('@media (max-width: 768px)', globals.indexOf('.hero-express')));
    expect(base, 'no base margin — desktop gets nothing').toMatch(/\.hero-row-cta\s+\{ margin-top: \d\dpx; \}/);
    expect(mobile).toMatch(/\.hero-row-cta\s+\{ margin-top: \d\dpx; \}/);
    // The inline margin on .hero-cta-row outranks a media query, so the mobile
    // override needs !important — without it it reads as having no effect.
    expect(mobile).toMatch(/\.hero-cta-row \{ margin-bottom: 0 !important/);
  });

  it("fades the top of the photo with a mask, not another colour overlay", () => {
    // The hero background there is a radial red over a vertical gradient, so its
    // colour at the photo's top edge is not a value anything can hardcode. An
    // overlay would be a near-match, which shows as a band.
    const frame = globals.slice(globals.indexOf('.hero-photo-frame   {'), globals.indexOf('.hero-scroll-cue'));
    expect(frame).toMatch(/mask-image: linear-gradient\(180deg, transparent 0%/);
    expect(frame).toMatch(/-webkit-mask-image/);
    // …and the bottom overlay must no longer darken the top, or the dissolve
    // carries a grey haze inside it.
    expect(frame).toMatch(/background: linear-gradient\(180deg, rgba\(8,8,11,0\) 0%/);
  });
});

describe('the home page heading', () => {
  it('has exactly one <h1>, rendered once', () => {
    // 🔑 The phone-only version of this change kept a second copy of the
    // sentence in the hero as a <p> so desktop still showed it. Doing both
    // breakpoints removed that duplicate, and it must stay removed: the text is
    // admin-editable (`home_headline`), so a second copy would drift from the
    // DATABASE rather than from a commit — nothing in a diff would show it.
    expect(code(page).match(/<h1/g)?.length ?? 0).toBe(1);
    expect(code(page).match(/headline\.split/g)?.length ?? 0).toBe(1);
  });

  it('renders that <h1> below the email panel', () => {
    // Client: "delete 'research grade…' text on mobile or move it way down
    // somewhere below the email box if it may be important for SEO" — then the
    // same for desktop. It is important: the page's only heading, carrying the
    // head terms. So it moved rather than being deleted.
    const nl = code(page).indexOf('<NewsletterSignup');
    const h1 = code(page).indexOf('<h1');
    expect(nl).toBeGreaterThan(-1);
    expect(h1).toBeGreaterThan(nl);
    expect(page).toContain('className="home-h1"');
  });

  it('is not hidden at any width', () => {
    // It carries the head terms. A `display: none` at either breakpoint throws
    // that away at exactly the width Google indexes.
    expect(globals).toMatch(/\.home-h1-below\s+\{ font-size/);
    expect(globals).not.toMatch(/\.home-h1[^-][^{]*\{[^}]*display: none/);
  });
});

describe('what the client asked to be removed', () => {
  it('has no "About our 7OH" button', () => {
    expect(code(page)).not.toMatch(/About our 7OH/);
  });

  it('has no "Where most people start" eyebrow above Top Picks', () => {
    expect(code(page)).not.toMatch(/Where most people start/i);
  });

  it('still links to /learn from the nav rather than nowhere', () => {
    // Deleting the hero's second button must not orphan the page it went to.
    const nav = readFileSync(new URL('./nav.ts', import.meta.url), 'utf8');
    expect(nav).toContain("'/learn'");
  });
});
