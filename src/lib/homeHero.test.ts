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

/** The mobile block of globals.css, where the hero order is set. */
const mobile = (() => {
  const at = globals.indexOf('.hero-banner .grid-hero > div:first-child { display: flex;');
  return at < 0 ? '' : globals.slice(at, at + 1400);
})();

describe('the mobile hero order', () => {
  it('is set from classes, never from :nth-child', () => {
    // A positional selector is correct exactly until someone adds or removes a
    // row, and it fails silently when they do.
    expect(code(mobile)).not.toMatch(/:nth-child/);
    for (const cls of ['.hero-row-timer', '.hero-stats', '.hero-row-cta', '.hero-photo-mobile']) {
      expect(mobile, cls).toMatch(new RegExp(`\\${cls}\\s*\\{ order: \\d`));
    }
  });

  it('runs countdown → stats → button → photo', () => {
    // The order the client asked for, and the order the fade below depends on:
    // the photo's top dissolves into the background right under the button, so
    // anything landing between the two would sit on the dissolve.
    const order = (cls: string) => Number(mobile.match(new RegExp(`\\${cls}\\s*\\{ order: (\\d)`))?.[1]);
    expect(order('.hero-row-timer')).toBeLessThan(order('.hero-stats'));
    expect(order('.hero-stats')).toBeLessThan(order('.hero-row-cta'));
    expect(order('.hero-row-cta')).toBeLessThan(order('.hero-photo-mobile'));
  });

  it('every ordered class exists in the page', () => {
    // An order on a class nothing renders is a rule that does nothing, which is
    // the same silent shape as the numbering bug.
    for (const cls of ['hero-row-logo', 'hero-row-timer', 'hero-row-cta']) {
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

  it('leaves air above the Shop button', () => {
    // "Spacing between the 'shop catalog' button and text just above it is a bit
    // tight." The inline margin on .hero-cta-row outranks a media query, so the
    // override needs !important — without it this reads as having no effect.
    expect(mobile).toMatch(/\.hero-row-cta\s+\{ margin-top: \d\dpx; \}/);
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
