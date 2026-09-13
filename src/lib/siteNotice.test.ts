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
