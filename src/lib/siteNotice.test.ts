// The site-wide notice bar.
//
// Added 2026-09-13 for the repricing. Every failure mode here is silent — a bar
// that reaches nobody, a bar that shoves the page down on every load, or a
// claim that is false in four provinces — so each one gets a guard.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_NOTICE, NOTICE_KEY } from './siteNotice';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const CONFIG = src('src/lib/siteNotice.ts');
const COMPONENT = src('src/components/SiteNotice.tsx');
const LAYOUT = src('src/app/layout.tsx');
const CSS = src('src/app/globals.css');
const text = `${SITE_NOTICE.lead} ${SITE_NOTICE.detail}`;

/**
 * The `@media (prefers-reduced-motion: no-preference)` block that carries the
 * bounce.
 *
 * ⚠️ Found by anchoring on the RULE and scanning back to its gate, not by
 * `indexOf` on the gate — `globals.css` already has an earlier
 * `no-preference` block (for `.rise`), so the obvious lookup reads a block that
 * has nothing to do with this one and passes or fails for unrelated reasons.
 */
function motionBlock(): string {
  const rule = CSS.indexOf('.site-notice-text { animation:');
  if (rule < 0) return '';
  const gate = CSS.lastIndexOf('@media (prefers-reduced-motion', rule);
  if (gate < 0) return '';
  // 🔴 The gate has to be the one that WRAPS this rule, not merely the nearest
  // one above it — and this line exists because a mutation walked through the
  // version without it. Declare the animation outside any media query and
  // `lastIndexOf` still finds the `.rise` block far up the file, so the slice
  // contains "no-preference" and the guard passes while the motion is in fact
  // unconditional: exactly the state it is meant to forbid. Nothing but the
  // block's own opening brace may sit between the two.
  if (!/^@media \(prefers-reduced-motion: no-preference\) \{\s*$/.test(CSS.slice(gate, rule))) return '';
  return CSS.slice(gate, CSS.indexOf('}', CSS.indexOf('}', rule) + 1) + 1);
}

describe('what the notice is allowed to say', () => {
  it('🔴 never claims tax is INCLUDED', () => {
    // The opposite of what checkout does. taxCopy.test.ts sweeps src/ for this
    // already; stating it here too means the rule is visible in the file
    // somebody edits when they reword the bar.
    expect(text).not.toMatch(/tax(es)?\s+(are|is)?\s*included|incl\.?\s*tax|including tax/i);
  });

  it('🔴 never names a tax RATE', () => {
    // The rate belongs to the province and spans 5% (AB, NT, NU, YT) to 15%
    // (NB, NL, PE). Any figure here is wrong for most of the country, and this
    // bar renders on every page rather than on the one screen that knows an
    // address.
    expect(text).not.toMatch(/\d+(\.\d+)?\s*%/);
    expect(text).not.toMatch(/\b(gst|pst|hst|qst)\b/i);
  });

  it('says tax is ADDED at checkout, which is what the store does', () => {
    expect(text).toMatch(/checkout/i);
    expect(text).toMatch(/\badded\b/i);
  });

  it('🔴 the copy cannot be lengthened without re-measuring', () => {
    // 87 characters is the wording that was MEASURED at two lines down to
    // 320px. The owner's literal ask — the same sentence keeping the word
    // "now" — is 91, and that one renders as THREE lines / 73px at 320px,
    // which comes straight off the opening screen of every page.
    //
    // ⚠️ This is a character count, not a width: "WWWW" is wider than "iiii",
    // so it can neither prove a longer string wraps nor a shorter one fits.
    // That is not what it is for. It is a TRIPWIRE — the one thing standing
    // between a future edit and the third line, forcing the sweep in
    // `scratchpad/notice-candidates.js` to be re-run rather than the height
    // being guessed at. **Re-measure, then raise this to what you measured**,
    // the same rule as shippingHolidays.test.ts's coverage floor: the number
    // moves with evidence, never to make a build go green.
    expect(text.length).toBeLessThanOrEqual(87);
  });

  it('⚠️ the outcome claim stays hedged', () => {
    // "About the same" is honest across a ten-point spread of provincial rates;
    // "the same" or "lower everywhere" would not be — a 12% cut lands Alberta
    // ~8% cheaper and New Brunswick ~1% dearer. This is the one claim on the
    // bar a customer can check against their own receipt.
    expect(text).toMatch(/about the same|close to|roughly/i);
    expect(text).not.toMatch(/\b(always|guarantee\w*|never more|no more than)\b/i);
    expect(text).not.toMatch(/lower (in|for) (every|all)\b/i);
  });
});

describe('the dismissal cannot silently reach nobody', () => {
  it('🔴 the key is VERSIONED', () => {
    // Dismissal is permanent per browser. A later message under this same key
    // would be invisible to everyone who dismissed this one, with nothing on
    // any screen saying so.
    expect(NOTICE_KEY).toMatch(/_v\d+$/);
  });

  it('🔴 the pre-paint script INTERPOLATES the key, never retypes it', () => {
    // Two copies of a storage key drift in the worst direction: the script
    // stops matching what the component writes, so dismissing appears to work
    // and the bar returns on the next page load, for ever.
    expect(LAYOUT).toMatch(/JSON\.stringify\(NOTICE_KEY\)/);
    expect(LAYOUT).toMatch(/data-notice-done/);
    // And the literal must NOT appear anywhere but its own module.
    expect(LAYOUT).not.toContain(NOTICE_KEY);
    expect(COMPONENT).not.toContain(NOTICE_KEY);
    expect(CONFIG).toContain(NOTICE_KEY);
  });

  it('the component writes the same key it was given', () => {
    expect(COMPONENT).toMatch(/localStorage\.setItem\(NOTICE_KEY/);
  });

  it('🔴 the write is wrapped, and the attribute is set FIRST', () => {
    // `setItem` throws outright where site data is blocked, not just on a full
    // quota — so an unwrapped write turns Dismiss into a button that throws and
    // visibly does nothing. Setting the attribute before the write means the
    // dismiss still works for the session either way.
    const fn = COMPONENT.slice(COMPONENT.indexOf('const dismiss'), COMPONENT.indexOf('return ('));
    expect(fn).toMatch(/try\s*\{[\s\S]*localStorage\.setItem/);
    expect(fn.indexOf('setAttribute')).toBeLessThan(fn.indexOf('localStorage.setItem'));
  });
});

describe('it cannot shove the page down or eat the viewport', () => {
  it('🔴 hidden with display, never visibility or opacity', () => {
    // A hidden-but-laid-out bar reserves its full height at the top of every
    // page — the AnimateIn failure, content occupying space it is not drawing.
    expect(CSS).toMatch(/html\[data-notice-done="1"\] \.site-notice \{ display: none !important; \}/);
  });

  it('🔴 the STICKY is on the wrapper, never on .site-notice itself', () => {
    // The owner asked for the bar to stay on screen while scrolling
    // (2026-09-13). Sticking `.site-notice` on its own is the obvious way and
    // it is broken in the way that hides itself: the header is also `top: 0`
    // and sits at z-index 100, so it pins to the same line and paints straight
    // over the bar. It looks correct until you scroll, and then the notice is
    // gone — the exact complaint this answers.
    expect(CSS).toMatch(/\.site-top \{ position: sticky; top: 0; z-index: 100; \}/);
    const rule = CSS.slice(CSS.indexOf('.site-notice {'), CSS.indexOf('.site-notice-text'));
    expect(rule).not.toMatch(/position:\s*(sticky|fixed)/);
  });

  it('🔴 the notice and the header are inside ONE wrapper, notice first', () => {
    // They have to pin as a single block. Offsetting the header by the bar's
    // height instead needs a number that changes with wrapping — 55px on a
    // phone, 44 at 768, 46 at 1280 — so it is wrong at some width by
    // construction. Order matters too: the notice reads above the header.
    const w = src('src/components/ClientWrapper.tsx');
    const open = w.indexOf('<div className="site-top">');
    expect(open).toBeGreaterThan(-1);
    const block = w.slice(open, w.indexOf('</div>', open));
    expect(block).toContain('<SiteNotice />');
    expect(block).toContain('<Header />');
    expect(block.indexOf('<SiteNotice />')).toBeLessThan(block.indexOf('<Header />'));
  });

  it('one switch turns it off everywhere', () => {
    expect(COMPONENT).toMatch(/if \(!SITE_NOTICE\.enabled/);
  });

  it('🔴 the lead uses --forest-text, not the brand red', () => {
    // The bar's ground is --forest-tint, where the logo shade measures 3.61:1 —
    // under the AA floor at this size. --forest-text is 5.18:1 there. The rule
    // is recorded in brand.ts: brand red for buttons and large type, this one
    // when the red IS the words.
    const rule = CSS.slice(CSS.indexOf('.site-notice-text strong'));
    expect(rule.slice(0, 120)).toMatch(/var\(--forest-text\)/);
  });

  it('🔴 the motion is gated on no-preference, not switched off under reduce', () => {
    // Client, 2026-09-13: "make it move a bit from side to side … like some
    // automation where the text bounces against a wall".
    //
    // The two spellings are not equivalent. Gating on `no-preference` means
    // there is no animation to override for anyone who asked their OS for less
    // motion; declaring it unconditionally and cancelling it under `reduce`
    // leaves a rule that a later, more specific selector can silently win
    // against. It matters more here than anywhere else on this site: the bar is
    // STICKY, so the movement is in permanent chrome on every page for the
    // whole session rather than something scrolled past once.
    const block = motionBlock();
    expect(block).toMatch(/no-preference/);
    expect(block).toMatch(/\.site-notice-text\s*\{[^}]*animation:\s*noticeBounce/);
    // And nothing declares it outside that gate.
    const outside = CSS.replace(block, '');
    expect(outside).not.toMatch(/\.site-notice-text\s*\{[^}]*animation:/);
  });

  it('🔴 it BOUNCES — alternate and ease-in-out, not a linear loop', () => {
    // `alternate` is what makes it a bounce rather than a marquee, and
    // `ease-in-out` is what makes it read as hitting something: it decelerates
    // into each wall and accelerates away. A linear loop is a different effect
    // and not what was asked for.
    const block = motionBlock();
    expect(block).toMatch(/alternate/);
    expect(block).toMatch(/ease-in-out/);
    expect(CSS).toMatch(/@keyframes noticeBounce/);
  });

  it('🔴 the amplitude stays under the side padding, so nothing is clipped', () => {
    // The bar is `overflow: hidden`, so an amplitude that overshoots does not
    // look broken — it quietly eats the end of the message the bar exists to
    // deliver. The narrowest side padding is 14px (left, at ≤359px).
    const amp = Number(/--notice-bounce:\s*(\d+(?:\.\d+)?)px/.exec(CSS)?.[1]);
    expect(Number.isFinite(amp)).toBe(true);
    expect(amp).toBeLessThan(14);
    const rule = CSS.slice(CSS.indexOf('.site-notice {'), CSS.indexOf('.site-notice-text'));
    expect(rule).toMatch(/overflow:\s*hidden/);
  });

  it('the copy is bolder without darkening the ground under it', () => {
    // "A bit more bold" was answered with weight and ink. A heavier BACKGROUND
    // would have taken the lead's 5.18:1 on --forest-tint back down, which is
    // the one figure on this bar that was measured rather than chosen.
    const rule = CSS.slice(CSS.indexOf('.site-notice-text {'), CSS.indexOf('.site-notice-text strong'));
    expect(rule).toMatch(/font-weight:\s*500/);
    expect(rule).toMatch(/color:\s*var\(--ink\)/);
    expect(rule).not.toMatch(/color:\s*var\(--ink-2\)/);
    expect(CSS.slice(CSS.indexOf('.site-notice {'), CSS.indexOf('.site-notice-text')))
      .toMatch(/background:\s*var\(--forest-tint\)/);
  });

  it('the dismiss button has a name of its own', () => {
    // The glyph is aria-hidden, so without this the button announces as
    // nothing at all.
    expect(COMPONENT).toMatch(/aria-label="Dismiss/);
  });

  it('siteNotice.ts stays import-free', () => {
    // layout.tsx interpolates NOTICE_KEY into a pre-paint script, and every
    // page imports it. Same rule as shippingRates.ts and packStock.ts.
    expect(CONFIG).not.toMatch(/^\s*import\s/m);
  });
});
