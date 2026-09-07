// The home page hero on a phone, where ~99% of the traffic is.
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
    for (const cls of ['hero-row-logo', 'hero-row-timer', 'hero-row-cta', 'hero-row-h1']) {
      expect(page, cls).toContain(`className="${cls}`);
    }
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
  it('has exactly one <h1>', () => {
    // The hero renders the same sentence for desktop, deliberately as a <p>:
    // two <h1>s, one hidden per breakpoint, is the obvious way to do this and
    // the wrong one.
    expect(code(page).match(/<h1/g)?.length ?? 0).toBe(1);
  });

  it('renders that <h1> below the email panel', () => {
    // Client: "delete 'research grade…' text on mobile or move it way down
    // somewhere below the email box if it may be important for SEO." It is —
    // this is the page's only heading and it carries the head terms — so it
    // moved rather than being hidden on the breakpoint Google indexes.
    const nl = code(page).indexOf('<NewsletterSignup');
    const h1 = code(page).indexOf('<h1');
    expect(nl).toBeGreaterThan(-1);
    expect(h1).toBeGreaterThan(nl);
    expect(page).toContain('className="home-h1-mobile"');
  });

  it('draws both copies from the same string', () => {
    // A second hand-written copy of the sentence would drift the first time
    // anyone edited one — and this one is editable from /admin (`home_headline`),
    // so the drift would arrive from the database rather than from a commit.
    expect(code(page)).toMatch(/const headlineParts = /);
    // Two call sites — the desktop hero's <p> and the phone's <h1> — and no
    // third copy of the sentence written out by hand.
    expect(code(page).match(/headlineParts\(/g)?.length ?? 0).toBe(2);
  });

  it('is visible on a phone and hidden on a desktop', () => {
    expect(globals).toMatch(/\.home-h1-mobile \{ display: none; \}/);
    expect(globals).toMatch(/\.home-h1-mobile\s+\{ display: block; \}/);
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
