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

/**
 * The `quoteAddress` memo: the ONE expression deciding whether this address can
 * be quoted, read by the effect and by the Place-order gate alike.
 *
 * 🔴 Sliced by name rather than by position. Two copies of this condition is
 * precisely what the gate cannot survive — see the `quotePending` tests below.
 */
const quoteAddress = (() => {
  const at = code.indexOf('const quoteAddress = useMemo(');
  // ⚠️ Anchored on the memo's OWN dep array, not on the next `], ` — the
  // first draft used that and sliced an empty string, so every assertion
  // below passed against anything. Hence the "found it at all" test.
  const end = code.indexOf('}, [form.postal', at);
  return at < 0 || end < 0 ? '' : code.slice(at, end);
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
    // ⚠️ REWRITTEN 2026-09-24, in the change that moved this condition into
    // `quoteAddress` so the Place-order gate could read the SAME expression.
    // These used to require the trimming and the test inline in the effect,
    // i.e. they pinned the mechanism; the property — an address is not quoted
    // until a carrier could actually price it — is unchanged and still checked,
    // one level up.
    expect(quoteAddress).toMatch(/const street = form\.address\.trim\(\)/);
    expect(quoteAddress).toMatch(/const city = form\.city\.trim\(\)/);
    expect(quoteAddress).toMatch(/isCanadianPostal\(postal\) && !!province && !!street && !!city/);
    // …and the effect is what acts on it, or the condition is decoration.
    expect(effect).toMatch(/if \(!quoteAddress\.ok\)/);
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
    // In the `ok` EXPRESSION, not merely imported — an import that nothing
    // branches on is exactly what this reads like when it is broken.
    const ok = quoteAddress.slice(quoteAddress.indexOf('const ok ='));
    expect(ok.slice(0, ok.indexOf(';'))).toMatch(/!provinceMismatch\(province, postal\)/);
    // Gated on the same trimmed `postal` it posts, for the reason the test
    // below gives about street and city.
    expect(quoteAddress).not.toMatch(/provinceMismatch\(province, form\.postal\)/);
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

  it('⚠️ the EFFECT still never blocks checkout', () => {
    // The flat rate is the designed floor: an address a carrier will not price,
    // a provider outage or a slow response all fall back to it rather than
    // stopping the order. Tightening the gate above must not change that — the
    // effect only decides whether to ASK.
    // ⚠️ Narrowed to the effect in the same change that added `quotePending`,
    // which DOES hold the button — briefly, and only while a real quote is on
    // its way. The tests below are what bound that.
    expect(code).toMatch(/FLAT_RATE_FALLBACK/);
    expect(effect).not.toMatch(/setErrors|setFormError|disabled/);
  });
});

// ── The customer cannot COMMIT to the flat rate while a quote is in flight ──
//
// The fourth cause of a $25 order, and the only one that leaves nothing in
// `error_log`: `validateShipping` returns at its first line when the claim
// already equals `FLAT_RATE_FALLBACK`, so every instrumented path added for the
// other three is skipped. The window is the effect's 900ms debounce — during
// which there is no spinner, no notice and no selected rate — plus up to ~12s
// of ClickShip polling.
describe('the Place order button waits for the quote', () => {
  it('found the gate and the memo at all', () => {
    // Both slices empty would make every assertion here pass vacuously.
    expect(quoteAddress.length).toBeGreaterThan(80);
    expect(code).toMatch(/const quotePending =/);
  });

  it('🔴 disables Place order while a quote is pending', () => {
    const btn = code.slice(code.indexOf('onClick={handleCheckout}'));
    expect(btn.slice(0, btn.indexOf('</button>'))).toMatch(/disabled=\{submitting \|\| quotePending(?: \|\| etAckMissing)?\}/);
  });

  it('🔴 and says so, rather than looking broken', () => {
    // A red button that does nothing when pressed reads as the checkout being
    // broken — the complaint this whole area keeps producing.
    const btn = code.slice(code.indexOf('onClick={handleCheckout}'));
    expect(btn.slice(0, btn.indexOf('</button>'))).toMatch(/quotePending \?/);
  });

  it('🔴 refuses inside handleCheckout too, not only on the button', () => {
    // A stray Enter key or a second click on the same tick must not slip an
    // order through at the flat rate while its real quote is still running.
    const fn = code.slice(code.indexOf('const handleCheckout = async'));
    const head = fn.slice(0, fn.indexOf('if (!validate())'));
    expect(head).toMatch(/if \(quotePending\)/);
    expect(head).toMatch(/return;/);
  });

  it('🔴 is derived from the SAME condition the effect gates on', () => {
    // The load-bearing property. A gate that believes an address is quotable
    // when the effect does not would hold the button FOR EVER, on an address
    // nobody is asking a carrier about — turning a $25 order into no order.
    const gate = code.slice(code.indexOf('const quotePending ='));
    expect(gate.slice(0, gate.indexOf(';'))).toMatch(/quoteAddress\.ok/);
    expect(effect).toMatch(/if \(!quoteAddress\.ok\)/);
  });

  it('🔴 lifts on EITHER outcome, so it cannot stick', () => {
    // A rate is selected (the effect auto-selects rates[0]) or the notice is
    // raised. Every path of the effect, including the catch, reaches one of
    // them — so dropping either half here is what strands the customer.
    const gate = code.slice(code.indexOf('const quotePending ='));
    const expr = gate.slice(0, gate.indexOf(';'));
    expect(expr).toMatch(/!selectedRate/);
    expect(expr).toMatch(/!ratesUnavailable/);
    expect(effect).toMatch(/setRatesUnavailable\(rates\.length === 0\)/);
    expect(effect).toMatch(/setRatesUnavailable\(true\)/);
  });

  it('⚠️ never holds an address no carrier can price', () => {
    // `FLAT_RATE_FALLBACK` stays the designed floor. What changed is only that
    // the customer stops paying it while the real answer is still in flight —
    // not that an unquotable address is refused, which would turn a completed
    // order into an abandoned one.
    const gate = code.slice(code.indexOf('const quotePending ='));
    const expr = gate.slice(0, gate.indexOf(';'));
    expect(expr).not.toMatch(/ratesLoading/);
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
    const deps = code.slice(code.indexOf('}, [step, items, quoteAddress'));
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
