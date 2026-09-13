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
 * `dismissal lasts the SESSION` test below failed for exactly that reason
 * before this existed. Precedent: cron.test.ts, dbFallback.test.ts.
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
    expect(COMPONENT).toMatch(/sessionStorage\.setItem\(NOTICE_KEY/);
  });

  it('🔴 dismissal lasts the SESSION, not for ever', () => {
    // Andrew, 2026-09-13: "one thing I noticed is that the banner disappears
    // after seeing it once". It shipped on localStorage, so one click retired
    // the message permanently in that browser — and the audience is the
    // RETURNING customer, who comes back days later to moved prices with no
    // explanation left on screen. Reading a notice once is not the same as
    // having understood it.
    //
    // ⚠️ Asserted as the ABSENCE of localStorage as well as the presence of
    // sessionStorage: the two are one character apart, both are real APIs, and
    // a half-converted dismiss would keep working in every test that only
    // looks for the new call.
    //
    // 🔑 Comments are stripped first, and this test failed without it — the
    // component's own note explains that the bar SHIPPED on localStorage, so
    // an absence check over the raw text reports the explanation as the bug.
    // Same guard, same reason, as cron.test.ts and dbFallback.test.ts.
    expect(noComments(COMPONENT)).not.toMatch(/\blocalStorage\b/);
    expect(LAYOUT).toMatch(/sessionStorage\.getItem\(\$\{JSON\.stringify\(NOTICE_KEY\)\}/);
  });

  it('🔴 the script and the component read the SAME storage area', () => {
    // The second half of the drifting-key trap, and it fails identically: the
    // pre-paint script reading localStorage while the component writes
    // sessionStorage means dismissing appears to work and the bar is back on
    // the very next page load, for ever, with nothing reporting it.
    const area = (s: string) => (/\bsessionStorage\b/.test(s) ? 'session' : /\blocalStorage\b/.test(s) ? 'local' : 'none');
    // Slice the notice script out of layout.tsx — the age gate above it uses
    // localStorage legitimately, so the whole file cannot be read as one.
    const noticeScript = LAYOUT.slice(LAYOUT.indexOf('data-notice-done') - 400, LAYOUT.indexOf('data-notice-done') + 200);
    expect(area(noticeScript)).toBe('session');
    expect(area(COMPONENT.slice(COMPONENT.indexOf('const dismiss')))).toBe('session');
  });

  it('🔴 the write is wrapped, and the attribute is set FIRST', () => {
    // `setItem` throws outright where site data is blocked, not just on a full
    // quota — so an unwrapped write turns Dismiss into a button that throws and
    // visibly does nothing. Setting the attribute before the write means the
    // dismiss still works for the session either way.
    const fn = COMPONENT.slice(COMPONENT.indexOf('const dismiss'), COMPONENT.indexOf('return ('));
    expect(fn).toMatch(/try\s*\{[\s\S]*sessionStorage\.setItem/);
    expect(fn.indexOf('setAttribute')).toBeLessThan(fn.indexOf('sessionStorage.setItem'));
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
