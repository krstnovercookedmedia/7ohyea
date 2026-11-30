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
    // ⚠️ Rewritten in the change that made it false: it required the host read
    // and `setAllowed` on one line, i.e. it pinned the statement's shape, and
    // the effect had to grow an `onStatus` call beside it. The property — the
    // host is read inside an effect, never during render — is unchanged.
    expect(src).toMatch(/squareFormAllowed\(squareClientConfig\(\), window\.location\.host\)/);
    expect(src).toMatch(/setAllowed\(ok\)/);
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

describe('🔴 "switched off here" is not "the form broke"', () => {
  // This cost real customers. On the live storefront the form renders
  // nothing while the credentials are sandbox, so "ready" is false there
  // forever — and a parent holding only a boolean told every card customer
  // on 7ohyea.ca that the card form had failed to load (ORD-MWZBPEEY).

  it('🔴 unavailable is ANNOUNCED, not just rendered as null', () => {
    expect(src).toMatch(/if \(!ok\) onStatus\?\.\('unavailable'\)/);
  });

  it('and the other states are distinct', () => {
    expect(src).toMatch(/onStatus\?\.\('ready'\)/);
    expect(src).toMatch(/onStatus\?\.\('failed'\)/);
  });

  it("🔴 'loading' is announced on every MOUNT", () => {
    // The parent keeps the last status it was told, and `failed` is terminal
    // — so switching payment method away and back gave a fresh, working form
    // while the cart still believed the old one had broken and refused to
    // charge. Caught by review, not by any assertion here.
    const eff = src.slice(src.indexOf('if (allowed !== true) return;'));
    expect(eff.slice(0, 500)).toMatch(/onStatus\?\.\('loading'\)/);
  });

  it('🔴 the callback cannot be a boolean again', () => {
    // A boolean is precisely what could not express the difference.
    expect(src).toMatch(/onStatus\?: \(s: SquareFormStatus\) => void/);
    expect(src).not.toMatch(/onReady/);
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

  it('tokenize answers a value rather than throwing', () => {
    // The caller has already placed the order; an exception here would be a
    // crash on a customer mid-purchase.
    //
    // ⚠️ Rewritten in the change that made it false: it required `return
    // null;`, i.e. it pinned the SHAPE of the answer, and the shape had to
    // grow a reason. The property — every path answers, none throws — is
    // unchanged and still checked.
    // ⚠️ Anchored on `async tokenize(`, NOT `async tokenize()`. The literal
    // empty parens went stale the moment the signature took a verification
    // argument, and `indexOf` answering -1 makes `slice` return the whole
    // tail of the file — or, here, an empty string that matches nothing and
    // fails against perfectly correct code. Name the function, not its
    // argument list.
    const tok = src.slice(src.indexOf('async tokenize('), src.indexOf('}), []);'));
    expect(tok.length).toBeGreaterThan(300);
    expect(tok).toMatch(/catch \{/);
    // three exits, all returning rather than throwing
    expect((tok.match(/return \{ token:/g) || []).length).toBeGreaterThanOrEqual(3);
    expect(tok).not.toMatch(/throw /);
  });

  it('🔴 and hands back WHY, not just null', () => {
    // Square names the field it rejected. The component shows that on the
    // checkout screen — which a failed tokenize causes to be replaced a
    // moment later — so the caller needs it too, or the customer is told
    // only that something was unreadable. ORD-MWZBK2VJ was exactly that.
    const tok = src.slice(src.indexOf('async tokenize('), src.indexOf('}), []);'));
    // Self-check: a slice that found nothing passes every absence assertion
    // and fails every presence one, which reads as a defect in the component.
    expect(tok.length).toBeGreaterThan(300);
    expect(tok).toMatch(/error: msg/);
    expect(tok).toMatch(/res\.errors\?\.find\(e => e\.message\)\?\.message/);
    // A refusal carrying no message still says something distinguishable.
    // ⚠️ `/res\.status/` alone SURVIVED this mutation — it is satisfied by the
    // `res.status === 'OK'` success test three lines above, which is a
    // different statement about a different branch. Anchored on the fallback
    // itself instead.
    expect(tok).toMatch(/res\.status \|\| 'no status'/);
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

describe('🔴 the postal field is NEVER prefilled or hidden', () => {
  // ⚠️ This block asserted the OPPOSITE for one afternoon, and the behaviour
  // it pinned broke checkout. Rewritten in the change that removed it, per
  // the standing rule — a test asserting removed behaviour goes red and then
  // goes unread, and here it would have read as an instruction to put the
  // prefill back.
  //
  // 🔑 Square decides that field's FORMAT from the card's ISSUING COUNTRY. A
  // US-issued card makes it a numeric ZIP, which will not take letters, so a
  // Canadian postal code pushed into it is rejected and `tokenize()` returns
  // no token — the charge never leaves the browser. ORD-MWZBK2VJ was exactly
  // that. Not a sandbox artifact: a real customer shipping to Canada on a US
  // card hits the same wall, and cannot pay at all.

  it('🔴 nothing is ever pushed into the postal field', () => {
    expect(src).not.toMatch(/postalCode:/);
    expect(src).not.toMatch(/\.configure\(/);
  });

  it('🔴 and the component takes no postal code at all', () => {
    // A prop that is accepted and ignored is the shape this project has
    // already been bitten by; the only safe version is not having one.
    expect(src).not.toMatch(/postalCode\??:/);
    expect(src).not.toMatch(/isCanadianPostal|normalizePostal/);
  });

  it('🔴 never tries to turn the field off either', () => {
    // `postalCode: false` belongs to the retired SqPaymentForm and causes
    // declines in CA/US/UK — the countries this store sells to.
    expect(src).not.toMatch(/postalCode: false/);
  });

  it('⚠️ the attach effect still depends on [allowed] alone', () => {
    // Unchanged by the removal, and the reason it mattered still holds: the
    // fields take about a second to mount, and re-attaching tears out
    // whatever was already typed into the card number.
    const after = src.slice(src.indexOf('card.attach(boxRef.current)'));
    const deps = /\}, (\[[^\]]*\])\);/.exec(after);
    expect(deps, 'no dependency array found after attach').toBeTruthy();
    expect(deps![1]).toBe('[allowed]');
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
