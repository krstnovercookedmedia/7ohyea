// The card form component.
//
// ⚠️ Static. This project has no DOM test setup — vitest runs in `node` and
// the glob is `*.test.ts` — so these read the component's source for the
// properties that are invisible until they bite in a real browser. The real
// check is a tokenize against Square's sandbox on a preview deploy, which
// cannot happen from this machine: Square's domains are refused at the egress
// proxy.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const raw = readFileSync(join(process.cwd(), 'src/components/SquareCardForm.tsx'), 'utf8');
// ⚠️ A plain strip, and this file's prose names most of the things it checks
// for — matching raw text would report the explanations as the code.
const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('🔴 it shows nothing it should not', () => {
  it('renders null when the form is not allowed', () => {
    // Sandbox credentials on the live storefront. The route refuses too, but
    // a form that cannot be paid with is worse than no form.
    expect(src).toMatch(/if \(allowed === false\) return null;/);
  });

  it('🔴 reads the host AFTER mount, never during render', () => {
    // `window.location` in the render path is a hydration mismatch — the
    // blogView.ts trap. Until it is known the component renders a placeholder.
    expect(src).toMatch(/useEffect\(\(\) => \{\s*setAllowed\(squareFormAllowed\(squareClientConfig\(\), window\.location\.host\)\);/);
    expect(src).toMatch(/if \(allowed === null\) return/);
    // 🔴 The INITIAL value must be a literal null, not derived from the
    // environment. A mutation moving the host read into the useState
    // initialiser survived everything above — which IS the hydration bug,
    // since the server renders one branch and the browser another.
    expect(src).toMatch(/useState<boolean \| null>\(null\)/);
    // and no bare window read outside an effect or a handler
    const render = src.slice(src.indexOf('if (allowed === null)'));
    expect(render).not.toMatch(/window\./);
  });
});

describe('🔴 the SDK is loaded once', () => {
  it('through a module-level promise', () => {
    // The component remounts whenever the customer switches payment method.
    // Appending the tag again gives two copies of the SDK and an attach that
    // fails naming nothing.
    expect(src).toMatch(/let sdkPromise: Promise<SquareSdk> \| null = null;/);
    expect(src).toMatch(/if \(sdkPromise\) return sdkPromise;/);
  });

  it('and the promise is CLEARED when the load fails', () => {
    // Otherwise a customer who drops connection mid-load is stuck with a
    // permanently rejected promise and the form never appears again.
    const onerror = src.slice(src.indexOf('el.onerror'));
    expect(onerror.slice(0, 160)).toMatch(/sdkPromise = null/);
  });

  it('🔴 picks the url by environment', () => {
    // The sandbox script will not tokenize for a production application.
    expect(src).toMatch(/squareSdkUrl\(cfg\.sandbox\)|squareSdkUrl\(sandbox\)/);
    expect(src).not.toMatch(/squarecdn\.com/); // never hardcoded here
  });
});

describe('🔴 it cleans up after itself', () => {
  it('destroys the card on unmount', () => {
    // Switching payment method and back otherwise leaves the old iframes
    // attached and the next attach throws.
    const cleanup = src.slice(src.indexOf('return () => {'));
    expect(cleanup.slice(0, 400)).toMatch(/card\.destroy\(\)/);
  });

  it('does not attach after the effect was cancelled', () => {
    // An await between mount and attach is enough for the customer to switch
    // away; attaching then leaves a card nothing will ever destroy.
    expect((src.match(/if \(!live\)/g) || []).length).toBeGreaterThanOrEqual(3);
  });

  it('🔴 attaches to the ELEMENT, not a selector', () => {
    // Two forms mid-transition both match an id and the second attach throws.
    expect(src).toMatch(/card\.attach\(boxRef\.current\)/);
    expect(src).not.toMatch(/attach\('#/);
  });
});

describe('what the customer sees when it goes wrong', () => {
  it('🔴 surfaces Square’s own field error', () => {
    // "Enter a valid expiration date" names the field; "check your card
    // details" does not, on the one screen where they must work out what is
    // wrong before they will try again.
    expect(src).toMatch(/res\.errors\?\.find\(e => e\.message\)\?\.message/);
    expect(src).toMatch(/role="alert"/);
  });

  it('a failed load points at a payment method that works', () => {
    expect(src).toMatch(/e-Transfer/);
  });

  it('tokenize answers null rather than throwing', () => {
    // The caller has already placed the order; an exception here would be a
    // crash on a customer mid-purchase.
    const tok = src.slice(src.indexOf('async tokenize()'));
    expect(tok.slice(0, 900)).toMatch(/return null;/);
    expect(tok.slice(0, 900)).toMatch(/catch \{/);
  });
});

describe('details that only bite on a real phone', () => {
  it('🔴 card input is at least 16px', () => {
    // Below 16px iOS zooms the whole page on focus, on a checkout where ~99%
    // of traffic is a phone.
    const m = /fontSize: '(\d+)px'/.exec(src);
    expect(m, 'no input fontSize set on the card style').toBeTruthy();
    expect(Number(m![1])).toBeGreaterThanOrEqual(16);
  });

  it('error colours use the deeper red, which is the one for small text', () => {
    // --forest is 4.23:1 on white and under the AA floor for body text;
    // --forest-text exists for exactly this.
    expect(src).toMatch(/var\(--forest-text\)/);
  });
});

describe('🔴 no secret reaches this component', () => {
  it('it imports only the browser half', () => {
    expect(src).toMatch(/from '@\/lib\/squareClient'/);
    expect(src).not.toMatch(/squarePayment/);
    expect(src).not.toMatch(/SQUARE_ACCESS_TOKEN/);
  });

  it('it is a client component', () => {
    expect(raw.startsWith("'use client'")).toBe(true);
  });
});
