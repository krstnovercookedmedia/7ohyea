// The site-wide notice bar.
//
// Added 2026-09-13 for the repricing. Every failure mode here is silent — a bar
// that reaches nobody, a bar that shoves the page down on every load, or a
// claim that is false in four provinces — so each one gets a guard.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_NOTICE } from './siteNotice';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const CONFIG = src('src/lib/siteNotice.ts');
const COMPONENT = src('src/components/SiteNotice.tsx');
const LAYOUT = src('src/app/layout.tsx');
const CSS = src('src/app/globals.css');
const text = `${SITE_NOTICE.lead} ${SITE_NOTICE.detail}`;

/**
 * Strip `//` and block comments.
 *
 * 🔑 Every file here carries prose describing the bug it was fixed for, so an
 * absence check over the raw source reports the explanation as the fault. The
 * The absence checks below failed for exactly that reason before this
 * existed. Precedent: cron.test.ts, dbFallback.test.ts.
 */
function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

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

describe('there is no dismiss, and no machinery left behind it', () => {
  // Owner, 2026-09-13: "remove close button in banner". This bar has now been
  // through three positions on that question — permanent localStorage dismiss,
  // then a per-session one after Andrew reported it "disappears after seeing it
  // once", now none at all. Every step made the message harder to lose, which
  // is the direction each report pushed.
  //
  // These tests replaced five that asserted the dismiss, rewritten in the same
  // change that removed it rather than deleted: the property worth keeping is
  // that the FOUR pieces stay in step, and that is now checkable as an absence.

  it('🔴 the button is gone from the markup', () => {
    const c = noComments(COMPONENT);
    expect(c).not.toMatch(/<button/);
    expect(c).not.toMatch(/site-notice-x/);
    expect(c).not.toMatch(/onClick/);
  });

  it('🔴 nothing reads or writes storage for this bar', () => {
    // The key, the write and the pre-paint read went together. A leftover on
    // either side is worse than useless: a script reading a key nobody sets is
    // machinery the next reader has to disprove before touching anything here.
    //
    // 🔑 Comments stripped first — both files explain what the bar USED to do,
    // and an absence check over raw text reports the explanation as the bug.
    // Third time this rule has been needed (cron.test.ts, dbFallback.test.ts).
    const c = noComments(COMPONENT);
    expect(c).not.toMatch(/\b(session|local)Storage\b/);
    expect(c).not.toMatch(/data-notice-done/);
    expect(noComments(LAYOUT)).not.toMatch(/data-notice-done/);
    expect(noComments(LAYOUT)).not.toMatch(/NOTICE_KEY/);
    expect(noComments(CONFIG)).not.toMatch(/NOTICE_KEY/);
  });

  it('🔴 the CSS rule that hid it is gone too', () => {
    // It keyed on an attribute nothing stamps any more. Left in place it is a
    // rule that can never match, and the next person to add a × would find it
    // and assume the pre-paint half still exists.
    expect(noComments(CSS)).not.toMatch(/data-notice-done/);
  });

  it('⚠️ the age gate still has ITS pre-paint script', () => {
    // The notice script sat directly below the gate's in layout.tsx, and they
    // look alike. Removing one is a two-line edit away from removing both, and
    // the gate failing this way is silent for anyone who already passed it:
    // they simply meet the overlay again on every load.
    expect(LAYOUT).toMatch(/localStorage\.getItem\('7oh_age'\)/);
    expect(LAYOUT).toMatch(/data-age-ok/);
  });

  it('🔴 the component renders on the SERVER now', () => {
    // With no button there is no state and no effect, so nothing is left that
    // can hydrate mismatched — and the bar must keep reaching the server-
    // rendered HTML, which is the whole reason it could never be an
    // effect-gated client render in the first place.
    expect(noComments(COMPONENT)).not.toMatch(/'use client'/);
    expect(noComments(COMPONENT)).not.toMatch(/\buseState\b/);
  });
});

describe('it cannot shove the page down or eat the viewport', () => {
  it('🔴 switching it off renders NOTHING, not a hidden element', () => {
    // This replaced an assertion on the `html[data-notice-done]` rule, which
    // went with the dismiss. The property it existed for survives the removal
    // and is what is checked here instead: off must mean absent.
    //
    // A hidden-but-laid-out bar reserves its full height at the top of every
    // page — the AnimateIn failure, content occupying space it is not drawing —
    // and `SITE_NOTICE.enabled` is now the ONLY thing that ends this message,
    // so an early `return null` is the whole off switch.
    const c = noComments(COMPONENT);
    expect(c).toMatch(/if \(!SITE_NOTICE\.enabled\) return null;/);
    // And nothing in its own rules may hide it the laid-out way.
    const bar = noComments(CSS).slice(CSS.indexOf('.site-notice {'), CSS.indexOf('.site-notice-text'));
    expect(bar).not.toMatch(/visibility:\s*hidden|opacity:\s*0/);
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

  it('🔴 the GROUND is --forest-text, never the logo red', () => {
    // Client via Andrew, 2026-09-13: "make the banner bigger and more eye
    // grabbing too". The answer was to reverse figure and ground — a solid red
    // band with white words, rather than a tint the eye reads as chrome.
    //
    // Which red is not a matter of taste. White on the brand --forest is
    // 4.23:1, the trade-off brand.ts records as fine for buttons, badges and
    // large type and explicitly NOT for body text — which is what this whole
    // bar is. White on --forest-text (RED_DEEP) measures 5.95–6.02:1, read off
    // the rendered pixels by scratchpad/verify-notice-contrast.js at 320 / 390
    // / 768 / 1280. So this is the same rule the lead colour used to follow,
    // with figure and ground swapped.
    const bar = CSS.slice(CSS.indexOf('.site-notice {'), CSS.indexOf('.site-notice-text'));
    expect(bar).toMatch(/background:\s*var\(--forest-text\)/);
    // The failure this forbids is the tidy-looking one: "match the logo".
    expect(bar).not.toMatch(/background:\s*var\(--forest\)/);
  });

  it('🔴 the words on that ground are WHITE', () => {
    // A red ground with the old --ink body colour is the same bar with its
    // contrast thrown away (#131316 on #bf2220 is under 2:1), and it is what a
    // half-applied revert leaves behind.
    const rule = CSS.slice(CSS.indexOf('.site-notice-text {'), CSS.indexOf('.site-notice-text strong'));
    expect(rule).toMatch(/color:\s*#fff\b/);
    expect(rule).not.toMatch(/color:\s*var\(--ink/);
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

  it('the copy stays bold, and the lead is bolder still', () => {
    const rule = CSS.slice(CSS.indexOf('.site-notice-text {'), CSS.indexOf('.site-notice-text strong'));
    expect(rule).toMatch(/font-weight:\s*500/);
    const lead = CSS.slice(CSS.indexOf('.site-notice-text strong'));
    expect(lead.slice(0, 120)).toMatch(/font-weight:\s*[78]00/);
  });

  it('🔴 the narrowest phone is exempted from the size rise', () => {
    // Measured twice now, and 320px has paid both times. 13px wraps the
    // message to THREE lines there (79px against 58px at 12.5px) — 21px off
    // the opening screen of every page, on the device least able to spare it,
    // to make type half a pixel bigger. The red ground is what carries "eye
    // grabbing" at that width, and it costs no height at all.
    //
    // ⚠️ The exemption is ≤344px, NOT ≤359: a 360px screen fits 13px on two
    // lines and keeps it. Both numbers come from
    // scratchpad/measure-notice.js and neither should move without re-running
    // it — this is the same tripwire as the character cap above, and the same
    // rule: re-measure, then change the number to what you measured.
    // Comments stripped, for the same reason as above — this block's own note
    // quotes the 13px it exists to override.
    const css = noComments(CSS);
    const at = css.indexOf('@media (max-width: 344px)');
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf('}', css.indexOf('}', at) + 1) + 1);
    expect(block).toMatch(/\.site-notice-text\s*\{[^}]*font-size:\s*12\.5px/);
  });

  it('siteNotice.ts stays import-free', () => {
    // Every page renders the bar, so this is read on every request. It used to
    // matter more — layout.tsx interpolated NOTICE_KEY into a pre-paint script
    // — but the rule stands on its own: same as shippingRates.ts, packStock.ts.
    expect(CONFIG).not.toMatch(/^\s*import\s/m);
  });
});
