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

  it('tokenize answers a value rather than throwing', () => {
    // The caller has already placed the order; an exception here would be a
    // crash on a customer mid-purchase.
    //
    // ⚠️ Rewritten in the change that made it false: it required `return
    // null;`, i.e. it pinned the SHAPE of the answer, and the shape had to
    // grow a reason. The property — every path answers, none throws — is
    // unchanged and still checked.
    const tok = src.slice(src.indexOf('async tokenize()'), src.indexOf('}), []);'));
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
    const tok = src.slice(src.indexOf('async tokenize()'), src.indexOf('}), []);'));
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

describe('🔴 the postal code is prefilled, never hidden', () => {
  it('⚠️ only a COMPLETE code is ever sent', () => {
    // Pushing "V9T" mid-keystroke puts Square's own field into its error
    // state — a red box on the CARD while they are typing their ADDRESS,
    // which reads as the card being refused. Same completeness test the
    // quoting effect uses, so the two cannot disagree.
    expect(src).toMatch(/isCanadianPostal\(postalCode\) \? normalizePostal\(/);
    expect(src).toMatch(/: '';/);
  });

  it('and sent normalised', () => {
    // The compact form is what carrier APIs already receive; a separator has
    // been reported as mangled by the field's own validation.
    expect(src).toMatch(/normalizePostal\(String\(postalCode\)\)/);
  });

  it('🔴 is NOT a dependency of the attach effect', () => {
    // The fields take about a second to mount. Re-attaching on a keystroke
    // tears out whatever they had already typed into the card number — so the
    // attach effect reads it through a ref, and its deps stay [allowed].
    const after = src.slice(src.indexOf('card.attach(boxRef.current)'));
    const deps = /\}, (\[[^\]]*\])\);/.exec(after);
    expect(deps, 'no dependency array found after attach').toBeTruthy();
    expect(deps![1]).toBe('[allowed]');
  });

  it('supplies it at card creation as well as after', () => {
    // Without the first, somebody who filled the address before choosing Card
    // watches the field sit blank and then fill itself.
    const create = src.slice(src.indexOf('payments.card({'), src.indexOf('style: {'));
    expect(create).toMatch(/postalCode: postalRef\.current/);
    expect(src).toMatch(/card\.configure\(\{ postalCode: completePostal \}\)/);
  });

  it('⚠️ every configure failure is swallowed', () => {
    // `configure` is absent on older SDK builds and rejects on a value it
    // dislikes. Neither may break a card form that is otherwise working: the
    // worst case is the customer types six characters.
    const eff = src.slice(src.indexOf('if (!card?.configure) return;'));
    expect(eff.slice(0, 200)).toMatch(/\.catch\(\(\) => \{\}\)/);
    expect(src).toMatch(/configure\?:/); // optional on the type, so TS agrees
  });

  it('🔴 never tries to turn the field off', () => {
    // `postalCode: false` belongs to the retired SqPaymentForm and causes
    // declines in CA/US/UK — the countries this store sells to.
    expect(src).not.toMatch(/postalCode: false/);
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
