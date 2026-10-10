// 🔴 NOTHING RENDERED ON EVERY PAGE MAY DECLARE AN <h1>.
//
// `ClientWrapper` wraps every storefront page, and the age gate is in the HTML
// for EVERYONE — a returning visitor is hidden by CSS (`html[data-age-ok]`),
// not left out of the markup, which is the whole point of the server-rendering
// fix. So a heading in any of that chrome is a heading on all ~130 prerendered
// pages at once.
//
// It was an <h1> until 2026-10-10, so every page carried two: its own, and the
// gate's. Found by an SEO audit of one product page reporting "Multiple H1 tags
// found on this page" — which reads as a fault on that page, and was in fact
// site-wide. That is the shape worth guarding: a defect in shared chrome is
// reported as a defect in whichever page somebody happened to audit.
//
// ⚠️ This cannot be checked by rendering. There is no DOM test setup in this
// project (vitest is `environment: 'node'`, `*.test.ts` only), and the one
// thing a browser check would catch — two <h1>s in the served HTML — is exactly
// what a static read of the chrome can establish instead.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const SRC = new URL('../', import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, SRC), 'utf8');

/** This file's own prose names every pattern the assertions look for — `<h1`,
 *  `role="dialog"`, the heading id. Matching raw source reads the explanation
 *  as the thing explained, which is the `noComments()` rule this repo has now
 *  recorded ten times. */
const noComments = (s: string) =>
  s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const wrapper = read('components/ClientWrapper.tsx');

/**
 * The chrome, DERIVED from what ClientWrapper imports rather than listed here.
 *
 * A hand-written list is the `okService()` failure — a fixture standing next to
 * the code it checks, which stops covering the thing it names the moment a
 * component is added. The next persistent component is covered by this on the
 * day it is imported, with nobody remembering.
 */
const CHROME = [...wrapper.matchAll(/^import\s+(\w+)\s+from\s+'\.\/(\w+)'/gm)].map(m => m[2]);

describe('the persistent chrome carries no page heading', () => {
  it('found the chrome it is meant to be checking', () => {
    // A derived list that silently came back empty would make every assertion
    // below pass against anything — the guard that matched nothing, which this
    // repo has shipped more than once. ClientWrapper renders eight components.
    expect(CHROME.length).toBeGreaterThanOrEqual(6);
    expect(CHROME).toContain('AgeGate');
    expect(CHROME).toContain('Header');
    expect(CHROME).toContain('Footer');
  });

  for (const name of CHROME) {
    it(`${name} declares no <h1>`, () => {
      const src = noComments(read(`components/${name}.tsx`));
      expect(
        src,
        `${name} renders on every page, so an <h1> here is a duplicate H1 site-wide`,
      ).not.toMatch(/<h1[\s>]/);
    });
  }
});

describe('the age gate is a dialog, which is why it loses nothing', () => {
  const gate = noComments(read('components/AgeGate.tsx'));

  it('names itself to a screen reader', () => {
    // 🔴 The half that makes the demotion an improvement rather than a trade.
    // The overlay was an unlabelled <div> whose only accessible structure was
    // the <h1>; dropping the heading level without this would have been a real
    // loss. `aria-labelledby` is what names a dialog, and a heading inside a
    // named dialog reads better than a bare <h1> did.
    expect(gate).toMatch(/role="dialog"/);
    expect(gate).toMatch(/aria-modal="true"/);
    expect(gate).toMatch(/aria-labelledby="age-gate-title"/);
  });

  it('the id it points at is actually on the heading', () => {
    // A label pointing at nothing is worse than no label: it reads as done.
    expect(gate).toMatch(/<h2\s+id="age-gate-title"/);
  });

  it('still says what it is for', () => {
    // The gate is the legal 19+ assertion `/legality` and the research-use
    // framing rest on. Changing the markup must not quietly change the claim.
    expect(gate).toMatch(/19\+/);
  });
});
