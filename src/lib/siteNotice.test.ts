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

/**
 * The `.site-notice` rule itself.
 *
 * ⚠️ Anchored at a LINE START. `html[data-notice-done="1"] .site-notice {` — the
 * pre-paint hide — sits earlier in the file and contains the same substring, so
 * a bare `indexOf('.site-notice {')` lands on that rule instead and every
 * assertion below silently reads the wrong block.
 */
function barRule(): string {
  return CSS.slice(CSS.indexOf('\n.site-notice {') + 1, CSS.indexOf('.site-notice-text'));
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

describe('the dismiss, and its four pieces staying in step', () => {
  // Client, 2026-09-13: "a big X so that they can click it away like before"
  // and "once it's clicked away it shouldn't come back for future visits".
  //
  // ⚠️ This bar has now been through FOUR positions on the dismiss question —
  // permanent localStorage, then per-session after Andrew reported it
  // "disappears after seeing it once", then none at all, and now back to
  // permanent. These tests replaced five absence guards, rewritten in the same
  // change that made them false rather than deleted. The property being pinned
  // never moved: the four pieces have to agree, whichever way the answer goes.

  it('🔴 all FOUR pieces of the dismiss are present', () => {
    // Key · pre-paint script · CSS hide · button. Any three of them look like a
    // working dismiss while you build them, and the missing one fails in a way
    // that hides itself — see the individual tests below for each failure.
    const c = noComments(COMPONENT);
    expect(noComments(CONFIG)).toMatch(/export const NOTICE_KEY = /);
    expect(noComments(LAYOUT)).toMatch(/data-notice-done/);
    expect(noComments(CSS)).toMatch(/html\[data-notice-done="1"\] \.site-notice \{ display: none !important; \}/);
    expect(c).toMatch(/className="site-notice-x"/);
  });

  it('🔴 the script and the button use the SAME KEY and the SAME STORAGE AREA', () => {
    // The failure this forbids is the one that hides itself completely:
    // dismissing appears to work — the bar goes, because the component sets the
    // attribute itself — and it is back on the very next page load, for ever,
    // with nothing anywhere reporting it. Both halves can drift: a retyped key,
    // or localStorage on one side and sessionStorage on the other.
    //
    // 🔑 Comments stripped first. Both files explain the three earlier answers
    // to this question, and `sessionStorage` appears in that prose — an absence
    // check over raw text reports the explanation as the bug. Fourth time this
    // rule has been needed (cron.test.ts, dbFallback.test.ts).
    const c = noComments(COMPONENT);
    const l = noComments(LAYOUT);
    expect(c).toMatch(/localStorage\.setItem\(NOTICE_KEY, '1'\)/);
    expect(c).not.toMatch(/sessionStorage/);
    // Interpolated, never retyped — two copies of a storage key drift silently.
    expect(l).toMatch(/localStorage\.getItem\(\$\{JSON\.stringify\(NOTICE_KEY\)\}\)/);
    expect(l).not.toMatch(/sessionStorage/);
  });

  it('🔴 the key is versioned, so a later message reaches people who cleared this one', () => {
    // Dismissal is permanent again, so a reused key means a NEW announcement is
    // invisible to everyone who dismissed the last — silently, and to exactly
    // the returning customers these bars are written for. `…_v1` was written by
    // the first localStorage version, on the earlier wording and the earlier
    // tinted design; this is v2 for that reason.
    expect(NOTICE_KEY).toMatch(/_v\d+$/);
  });

  it('⚠️ the age gate still has ITS pre-paint script', () => {
    // The notice script sits directly below the gate's in layout.tsx, and they
    // look alike. Editing one is a two-line slip away from taking both, and the
    // gate failing this way is silent for anyone who already passed it: they
    // simply meet the overlay again on every load.
    expect(LAYOUT).toMatch(/localStorage\.getItem\('7oh_age'\)/);
    expect(LAYOUT).toMatch(/data-age-ok/);
  });

  it('🔴 the bar is still in the SERVER-rendered markup, not gated on an effect', () => {
    // The component is a client component again because it owns a button, but
    // the markup must still reach the first paint. Rendering nothing until an
    // effect has read storage pops the bar in after hydration and shoves every
    // page down on load; reading storage in the state initialiser is the
    // `blogView.ts` hydration mismatch instead. The pre-paint script is what
    // makes neither necessary — so `gone` must start `false`, with nothing
    // reading storage to decide it.
    const c = noComments(COMPONENT);
    expect(c).toMatch(/useState\(false\)/);
    expect(c).not.toMatch(/useEffect/);
    expect(c).not.toMatch(/getItem/);
  });

  it('🔴 the attribute is set BEFORE the storage write', () => {
    // `localStorage.setItem` throws in private mode and wherever site data is
    // blocked. Writing first means the click does nothing visible for those
    // visitors — a dismiss button that demonstrably does not dismiss. Setting
    // the attribute first degrades to a dismiss that lasts the page instead.
    const c = noComments(COMPONENT);
    expect(c.indexOf("setAttribute('data-notice-done'")).toBeLessThan(c.indexOf('localStorage.setItem'));
    expect(c).toMatch(/try \{\s*localStorage\.setItem/);
  });

  it('🔴 the × is BIG, and reads as a button without a hover', () => {
    // Client: "a big X". The version this replaces was 28px, transparent until
    // hover, at 75% white — and ~99% of this store's traffic is a phone, where
    // there is no hover at all, so it was a faint glyph with no button around
    // it. That is the report being answered, so the size and the resting fill
    // are both requirements rather than styling.
    const rule = noComments(CSS.slice(CSS.indexOf('.site-notice-x {'), CSS.indexOf('.site-notice-x:hover')));
    // Rewritten 2026-12-21: the box is now a 44px tap target (SEO audit) and
    // the painted disc is that box minus its padding, clipped to the content
    // box. The property this test exists for — a disc at least 34px across —
    // is unchanged; it is measured as box − 2 × padding instead of as box.
    const width = Number(/width:\s*(\d+)px/.exec(rule)?.[1]);
    const height = Number(/height:\s*(\d+)px/.exec(rule)?.[1]);
    const pad = Number(/padding:\s*(\d+)px/.exec(rule)?.[1] ?? 0);
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
    expect(rule).toMatch(/background-clip:\s*content-box/);
    expect(height - 2 * pad).toBeGreaterThanOrEqual(34);
    expect(width - 2 * pad).toBeGreaterThanOrEqual(34);
    // Visible at rest, not only on hover.
    expect(rule).toMatch(/background:\s*rgba\(255, 255, 255, \.\d+\)/);
    expect(rule).not.toMatch(/background:\s*none/);
    expect(rule).toMatch(/color:\s*#fff\b/);
    // And it is a real labelled control, not a bare glyph.
    expect(COMPONENT).toMatch(/aria-label="Dismiss this notice"/);
  });
});

describe('it cannot shove the page down or eat the viewport', () => {
  it('🔴 switching it off renders NOTHING, not a hidden element', () => {
    // Both ways out of this bar have to remove it from the layout, not merely
    // stop drawing it. A hidden-but-laid-out bar reserves its full height at
    // the top of every page — the AnimateIn failure, content occupying space it
    // is not drawing. The switch returns null; the dismiss uses `display: none`
    // (asserted above, and in the pre-paint rule itself).
    const c = noComments(COMPONENT);
    expect(c).toMatch(/if \(!SITE_NOTICE\.enabled \|\| gone\) return null;/);
    // And nothing in its own rules may hide it the laid-out way.
    const bar = noComments(barRule());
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
    const rule = barRule();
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
    const bar = barRule();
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

  it('🔴 the amplitude clears the padding AND the gap before the ×', () => {
    // The bar is `overflow: hidden`, so an amplitude that overshoots does not
    // look broken — it quietly eats the end of the message the bar exists to
    // deliver. Two walls, not one: the narrowest side padding is 14px, and the
    // text also has to stop short of the dismiss button. The amplitude came
    // down from 8px to 6px when the × returned and took that budget with it.
    const rule = barRule();
    const amp = Number(/--notice-bounce:\s*(\d+(?:\.\d+)?)px/.exec(CSS)?.[1]);
    const gap = Number(/gap:\s*(\d+(?:\.\d+)?)px/.exec(rule)?.[1]);
    expect(Number.isFinite(amp)).toBe(true);
    expect(Number.isFinite(gap)).toBe(true);
    expect(amp).toBeLessThan(14);
    expect(amp).toBeLessThan(gap);
    expect(rule).toMatch(/overflow:\s*hidden/);
  });

  it('🔴 the pulse DARKENS — it never brightens, and it is slow', () => {
    // Client, 2026-09-13: "it could still be overlooked, it still blends in.
    // Needs something that flashes maybe".
    //
    // Two properties, both of which a flashing bar gets wrong by default.
    //
    // 1. It darkens. White on the ground measures 6.06:1; white on the LOGO red
    //    is 4.23:1, under the AA floor for body text. A pulse toward the logo
    //    red would therefore spend part of every cycle below AA, invisibly, on
    //    every page. Darkening makes the measured figure the FLOOR of the
    //    effect rather than its average. Resting opacity 0 is the other half:
    //    a reduced-motion visitor gets the measured bar, not a dimmed one.
    // 2. It is slow. WCAG 2.3.1 forbids more than three flashes per second —
    //    a seizure risk, not a taste rule. `alternate` means one cycle is two
    //    durations, so the floor here is deliberately generous.
    const rule = noComments(CSS.slice(CSS.indexOf('.site-notice::before {'), CSS.indexOf('@keyframes noticePulse')));
    expect(rule).toMatch(/background:\s*var\(--forest-darker\)/);
    expect(rule).toMatch(/opacity:\s*0;/);
    const frames = CSS.slice(CSS.indexOf('@keyframes noticePulse'), CSS.indexOf('@keyframes noticePulse') + 200);
    expect(frames).toMatch(/from \{ opacity: 0; \}/);
    // Anything that could lighten the ground is the failure being forbidden.
    expect(rule).not.toMatch(/background:\s*(#fff|#ffffff|white|rgba\(255)/i);

    const dur = Number(/\.site-notice::before \{ animation: noticePulse (\d+(?:\.\d+)?)s/.exec(CSS)?.[1]);
    expect(Number.isFinite(dur)).toBe(true);
    // 2 × 0.17s would be three flashes a second exactly. Well clear of it.
    expect(dur).toBeGreaterThanOrEqual(0.8);
    expect(CSS).toMatch(/\.site-notice::before \{ animation: noticePulse [\d.]+s ease-in-out infinite alternate; \}/);
  });

  it('🔴 the pulse is gated on no-preference too, not just the bounce', () => {
    // A flashing banner is the single worst thing on this site to leave running
    // for someone who asked their OS for less motion — it is sticky chrome on
    // every page for the whole session. Both animations live in the one gated
    // block for that reason, and nothing declares either outside it.
    const block = motionBlock();
    expect(block).toMatch(/\.site-notice::before\s*\{[^}]*animation:\s*noticePulse/);
    const outside = CSS.replace(block, '');
    expect(outside).not.toMatch(/\.site-notice::before\s*\{[^}]*animation:/);
  });

  it('🔴 the pulse layer paints under the words, and cannot escape the bar', () => {
    // `z-index: -1` puts it above the bar's own background and below the text —
    // but a negative index escapes its parent unless the parent makes a
    // stacking context, and then it slides under the page instead, where it is
    // both invisible and paints over whatever is there. `isolation: isolate` is
    // what confines it; `position: relative` is what anchors `inset: 0`.
    // 🔑 Comments stripped. The rule's own note names `isolation: isolate` while
    // explaining why it is there, so deleting the declaration left the prose
    // behind and this guard passed against the mutant. Fifth time in this repo
    // (cron.test.ts, dbFallback.test.ts, and twice already in this file).
    const bar = noComments(barRule());
    expect(bar).toMatch(/position:\s*relative/);
    expect(bar).toMatch(/isolation:\s*isolate/);
    const rule = noComments(CSS.slice(CSS.indexOf('.site-notice::before {'), CSS.indexOf('@keyframes noticePulse')));
    expect(rule).toMatch(/z-index:\s*-1/);
    expect(rule).toMatch(/inset:\s*0/);
    // And it must never eat the click that the × is there to receive.
    expect(rule).toMatch(/pointer-events:\s*none/);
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
    // `layout.tsx` interpolates NOTICE_KEY into a script that runs before first
    // paint, and every page renders the bar — so this module is on the path of
    // every request. Same rule as shippingRates.ts, packStock.ts, fx.ts.
    expect(CONFIG).not.toMatch(/^\s*import\s/m);
  });
});
