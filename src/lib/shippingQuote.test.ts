// The cart's live-rate quoting effect.
//
// 🔴 Reported 2026-09-11: "checkout rates not showing sometimes, keeps flashing
// 'rates not available'". Three separate causes, all of them in the effect at
// src/app/cart/page.tsx that debounces /api/shipping-rates, and none of them
// visible from the rate code itself — the route and `getRates()` were working
// correctly throughout:
//
//   1. `items` was a fresh array on every render in express mode, so the effect
//      re-ran on its own state updates for ever. Guarded in buyNow.test.ts,
//      which is where the derivation lives.
//   2. Two quotes could be in flight at once and complete out of order.
//      ClickShip is accepted and then polled — ~14s of budget, 17s at the route
//      — so this is routine rather than a race you have to be unlucky to hit. A
//      slow earlier response landing last overwrote good rates with the
//      "couldn't get live carrier rates" warning, and its setRatesLoading(false)
//      cleared the spinner underneath a newer request that was still running.
//   3. The quote fired as soon as the POSTAL CODE and province were complete,
//      which autofill and ordinary typing both reach before the street line. A
//      carrier rejects an address with no street, so the panel came back empty
//      and told the customer to "double-check the postal code and province" —
//      blaming the one field they had actually finished.
//
// Grep assertions on purpose: this is a React effect in a client page, and the
// project has no DOM test setup (vitest is environment: 'node'). What can be
// checked statically is the shape, and every one of these failures is silent —
// the screen looks like a carrier problem in all three cases.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/cart/page.tsx', import.meta.url), 'utf8');
// Comments stripped: the notes above the effect quote the old code and describe
// the bugs, so matching raw text reports the explanation as the fault. Same
// guard as cron.test.ts and dbFallback.test.ts. Line comments FIRST — see the
// header of testingCopy.test.ts for the stray `/*` that makes the other order
// swallow whole regions of a file.
const code = src.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

/** The body of the live-rates effect, from its /api/shipping-rates call back to
 *  the useEffect that owns it. */
const effect = (() => {
  const at = code.indexOf("'/api/shipping-rates'");
  const start = code.lastIndexOf('useEffect(', at);
  const end = code.indexOf('}, [step, items', at);
  return start < 0 || end < 0 ? '' : code.slice(start, end);
})();

describe('the live-rate quote cannot be clobbered by a stale response', () => {
  it('found the effect at all', () => {
    // If this file stops locating it, every assertion below passes vacuously —
    // which is the failure mode a grep suite has to rule out first.
    expect(effect).toContain('/api/shipping-rates');
    expect(effect.length).toBeGreaterThan(200);
  });

  it('🔴 stamps each request and refuses to write state from an older one', () => {
    // A counter rather than an AbortController, deliberately: aborting cancels
    // the request at the edge and throws away a quote that is very likely the
    // one we want a second later. The cheap fix is to let it finish and ignore
    // it.
    expect(code).toMatch(/const rateReq = useRef\(0\)/);
    expect(effect).toMatch(/const seq = \+\+rateReq\.current/);
    // Both the success and the failure path have to check. The catch was the
    // easier one to forget and the more damaging to miss: a stale network error
    // sets ratesUnavailable, which is the exact warning being reported.
    expect(effect.match(/if \(seq !== rateReq\.current\) return;/g)?.length ?? 0).toBe(2);
  });

  it('🔴 a stale response does not clear the spinner either', () => {
    // This is the half that produced the warning rather than just a stale rate.
    // `setRatesLoading(false)` from an old request, while a newer one is still
    // polling ClickShip, unhides `ratesUnavailable && !ratesLoading` — so the
    // "we couldn't get live carrier rates" card appears *underneath* a quote
    // that is still running and about to succeed.
    expect(effect).toMatch(/if \(seq === rateReq\.current\) setRatesLoading\(false\)/);
    expect(effect).not.toMatch(/^\s*setRatesLoading\(false\);\s*$/m);
  });

  it('🔴 every early return invalidates the in-flight request', () => {
    // Leaving checkout, emptying the cart or clearing a field returns before
    // scheduling anything — but a request from the previous keystroke is still
    // running, and without bumping the counter it lands afterwards and
    // repopulates rates for an address the customer has since changed.
    const earlyReturns = effect.slice(0, effect.indexOf('const t = setTimeout'));
    expect(earlyReturns.match(/rateReq\.current\+\+/g)?.length ?? 0).toBe(2);
  });
});

describe('the quote waits for an address a carrier can actually price', () => {
  it('🔴 requires the street and the city, not just the postal code', () => {
    // The postal code completes before the street under autofill and often
    // under ordinary typing too. Quoting then is a guaranteed empty rate list,
    // and the empty list is indistinguishable from a carrier outage — so the
    // screen accused the postal code, which was the one part that was right.
    expect(effect).toMatch(/const street = form\.address\.trim\(\)/);
    expect(effect).toMatch(/const city = form\.city\.trim\(\)/);
    expect(effect).toMatch(/!isCanadianPostal\(postal\) \|\| !form\.province \|\| !street \|\| !city/);
  });

  it('🔴 refuses to quote a province that contradicts its own postal code', () => {
    // The form pre-selects BC and most traffic is a phone, so "Alberta postal
    // code, province still BC" is the common half-finished state rather than a
    // rare one. It is not quotable and asking anyway is worse than waiting:
    // UPS refuses outright ("Hard: The postal code T5G2L7 is invalid for BC
    // Canada"), which empties the rate list and makes the panel accuse the
    // address the customer got right — while Canada Post does NOT refuse, so
    // the alternative outcome is a rate priced for the wrong province.
    //
    // 🔑 The order route already refuses the same pairing before writing
    // anything. This is the cheap half of one rule, and the rule is what stops
    // an Alberta customer being charged BC's 12% tax.
    expect(effect).toMatch(/provinceMismatch\(form\.province, postal\)/);
    // In the GATE, not merely imported — an import that nothing branches on is
    // exactly what this reads like when it is broken.
    const gate = effect.slice(effect.indexOf('if (!isCanadianPostal(postal)'));
    expect(gate.slice(0, gate.indexOf(') {') + 3)).toMatch(/provinceMismatch/);
    // Gated on the same trimmed `postal` it posts, for the reason the test
    // below gives about street and city.
    expect(effect).not.toMatch(/provinceMismatch\(form\.province, form\.postal\)\)\s*\{/);
  });

  it('sends the same trimmed values it gated on', () => {
    // Gating on `street`/`city` and then posting `form.address`/`form.city`
    // would let a whitespace-only field through the guard and into the carrier
    // request — the guard would read as enforced and would not be.
    const body = effect.slice(effect.indexOf('body: JSON.stringify'));
    expect(body.slice(0, body.indexOf('});'))).toMatch(/street,/);
    expect(body.slice(0, body.indexOf('});'))).toMatch(/city,/);
    expect(body.slice(0, body.indexOf('});'))).not.toMatch(/street: form\.address|city: form\.city/);
  });

  it('⚠️ still never blocks checkout on a quote', () => {
    // The flat rate is the designed floor: an address a carrier will not price,
    // a provider outage or a slow response all fall back to it rather than
    // stopping the order. Tightening the gate above must not change that — the
    // effect only decides whether to ASK.
    expect(code).toMatch(/FLAT_RATE_FALLBACK/);
    expect(effect).not.toMatch(/setErrors|setFormError|disabled/);
  });
});

// ── "Try again", not "refresh the page" ─────────────────────────────────────
//
// Kyle, 2026-09-14: *"rates not showing up sometimes for some people. Can we
// make the default shipping charge $25.00 and make some kind of note at
// checkout to refresh the page if that rate is the only one showing"*.
//
// 🔴 **Taken literally that instruction would have cost the order it was meant
// to save.** The checkout `form` is plain `useState` initialised to empty
// strings — nothing persists it — so a reload wipes name, email, phone,
// street, unit, city and postal. Telling a customer on a phone, at the last
// screen before paying, to retype seven fields is a worse outcome than the flat
// rate they were going to accept anyway. A button re-runs the quote in place
// and keeps all of it.
describe('the rates-unavailable notice', () => {
  const notice = code.slice(code.indexOf('ratesUnavailable && !ratesLoading'));
  const block = notice.slice(0, notice.indexOf('{liveRates.length > 0'));

  it('🔴 offers a button and never tells the customer to reload', () => {
    expect(block).toMatch(/Try again/);
    expect(block).toMatch(/setRetryNonce\(n => n \+ 1\)/);
    expect(block).not.toMatch(/refresh|reload|location\.reload/i);
  });

  // 🔴 The half that fails silently: a button whose nonce is not a dependency
  // of the effect is a control that visibly does nothing, which is worse than
  // no button — the customer taps it, nothing changes, and they conclude the
  // checkout is broken rather than the address.
  it('🔴 re-runs the quote — the nonce is in the effect deps', () => {
    expect(code).toMatch(/const \[retryNonce, setRetryNonce\] = useState\(0\)/);
    const deps = code.slice(code.indexOf('}, [step, items, form.postal'));
    expect(deps.slice(0, deps.indexOf(']);'))).toMatch(/retryNonce/);
  });

  // One request path, so the out-of-order guard cannot be right in one place
  // and wrong in the other. A retry that built its own fetch would be a second
  // place to get `rateReq` wrong, on the screen where that costs an order.
  it('adds no second fetch of its own', () => {
    const calls = code.match(/\/api\/shipping-rates/g) || [];
    expect(calls).toHaveLength(1);
  });

  // The one customer-facing place allowed to name a shipping price, and it must
  // interpolate — a literal goes stale the moment the fallback moves, which is
  // exactly what it did at $12 and again now at $25.
  it('interpolates the fallback rather than naming a figure', () => {
    expect(block).toMatch(/\$\{FLAT_RATE_FALLBACK\}/);
    expect(block).not.toMatch(/\$\d/);
  });
});
