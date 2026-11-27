// Wiring the card form into the cart.
//
// 🔴 THE RULE THIS PINS: with Square unconfigured — or with sandbox
// credentials on the live storefront — checkout must behave exactly as it did
// before any of this existed. The whole native flow hangs off `cardReady`,
// which the FORM sets when its fields actually mount, so there is one switch
// and it cannot be true while the form is absent.
//
// ⚠️ Static. The cart is a 2,000-line client component and this project has no
// DOM test setup. The browser check is `scratchpad/shoot-checkout.js`, and the
// real proof is a tokenize against Square's sandbox on a preview deploy.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const raw = readFileSync(join(process.cwd(), 'src/app/cart/page.tsx'), 'utf8');
// ⚠️ Comment-stripped: this file's own prose quotes most of what is checked
// for, including the sentence the card flow removes.
const src = raw
  .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');

/**
 * The whole card-charge block, from its own first line to the persist that
 * follows it.
 *
 * ⚠️ Anchored on CODE at both ends. The obvious end marker is the comment
 * above the persist — and `src` has had its comments stripped, so that anchor
 * is -1 and `slice` silently hands back the last character of the file. Every
 * assertion then passes against anything. That is the eleventh time in this
 * project a check has been written against prose that is not there; it
 * self-checks its own size for the same reason.
 */
function chargeBlock(): string {
  // ⚠️ Anchored on the FIRST branch. It used to anchor on `!cardReady`, which
  // stopped being first the moment the `unavailable` arm was added above it —
  // so the block silently began one branch late and a check written about
  // that arm found nothing.
  const start = src.indexOf("if (form.paymentMethod === 'card' && cardStatus === 'unavailable')");
  const end = src.indexOf("localStorage.setItem('7oh_last_order'", start);
  expect(start, 'the card charge block moved').toBeGreaterThan(-1);
  expect(end, 'the persist after the charge block moved').toBeGreaterThan(start);
  return src.slice(start, end);
}

describe('🔴 one switch, set by the form itself', () => {
  it('cardReady starts false and is set by the form', () => {
    // Derived from config instead, it could be true while the form rendered
    // null — and the cart would wait for a token that never comes.
    // ⚠️ The PROPS, not the whole tag — this pinned the element's exact
    // spelling and has now gone red twice for props added beside them.
    //
    // ⚠️ And the flag is DERIVED from a status, not stored as a boolean:
    // "Square is switched off on this host" and "the form broke" are both
    // "not ready", and telling the first group their card form failed
    // reached live customers.
    expect(src).toMatch(/useState<SquareFormStatus>\('loading'\)/);
    expect(src).toMatch(/const cardReady = cardStatus === 'ready';/);
    const tag = src.slice(src.indexOf('<SquareCardForm'), src.indexOf('<SquareCardForm') + 200);
    expect(tag).toMatch(/ref=\{cardRef\}/);
    expect(tag).toMatch(/onStatus=\{setCardStatus\}/);
  });

  it('🔴 an unavailable form says NOTHING about a card form', () => {
    // The live storefront has no Square form at all. Before this branch the
    // `!cardReady` message fired there, telling every card customer the form
    // had failed to load — on a page that never had one.
    const block = chargeBlock();
    expect(block).toMatch(/cardStatus === 'unavailable'/);
    const idx = block.indexOf("cardStatus === 'unavailable'");
    const arm = block.slice(idx, block.indexOf('} else', idx));
    expect(arm).not.toMatch(/payError/);
    expect(arm).not.toMatch(/reportCardSkip/);
  });

  it("🔴 a declined order is not headed 'Order confirmed'", () => {
    // It is a contradiction, and the obvious reading — that the payment went
    // through — is the wrong one.
    expect(src).toMatch(/etransferOrder\.payError \? 'Payment needed'/);
  });

  it('🔴 does NOT hand the form a postal code', () => {
    // ⚠️ Asserted the opposite for one afternoon. Square formats that field
    // from the CARD'S issuing country, so a US card makes it a numeric ZIP
    // and a Canadian postal code pushed in is rejected — tokenize returns no
    // token and the charge never leaves the browser (ORD-MWZBK2VJ). Six
    // keystrokes saved against a sale that cannot complete.
    const tag = src.slice(src.indexOf('<SquareCardForm'), src.indexOf('<SquareCardForm') + 200);
    expect(tag).not.toMatch(/postalCode/);
  });

  it('the cart never reads Square config to decide', () => {
    // One source of truth. Two would eventually disagree about whether a card
    // can be taken, and the one that matters is whichever the charge reads.
    expect(src).not.toMatch(/squareFormAllowed|squareClientConfig|NEXT_PUBLIC_SQUARE/);
  });

  it('🔴 never imports the server half', () => {
    expect(src).not.toMatch(/squarePayment|SQUARE_ACCESS_TOKEN/);
  });
});

describe('🔴 the charge happens AFTER the order exists', () => {
  it('is inside the branch where the order came back', () => {
    // A charge with no order behind it is money taken that nothing can ship.
    const orderOk = src.indexOf('if (data.order) {');
    const charge = src.indexOf("fetch('/api/square/pay'");
    expect(orderOk).toBeGreaterThan(-1);
    expect(charge).toBeGreaterThan(orderOk);
  });

  it('sends the order number and the token, and NO amount', () => {
    const body = src.slice(src.indexOf("fetch('/api/square/pay'"), src.indexOf("fetch('/api/square/pay'") + 700);
    expect(body).toMatch(/orderNumber: order\.orderNumber/);
    expect(body).toMatch(/sourceId: cardToken/);
    expect(body).not.toMatch(/total|amount|price/i);
  });

  it('🔴 mints the idempotency key in the browser, once per attempt', () => {
    // Generated inside the route it would be fresh on every retry, which is
    // the double-charge safeguard gone.
    expect(src).toMatch(/idempotencyKey: crypto\.randomUUID\(\)/);
  });

  it('🔴 is gated on BOTH the method and the form being ready', () => {
    expect(src).toMatch(/form\.paymentMethod === 'card' && cardReady/);
  });
});

describe('🔴 every failure falls back to the existing flow', () => {
  it('the charge cannot throw out of checkout', () => {
    // ⚠️ Rewritten in the change that made it false: it anchored on the old
    // gate `card && cardReady`, i.e. it pinned the spelling of the very
    // condition that had to change — and `indexOf` answering -1 made it slice
    // the last character of the file and pass against anything. The property
    // is unchanged and now checked on the real block.
    const block = chargeBlock();
    expect(block).toMatch(/try \{/);
    expect(block).toMatch(/catch \{/);
  });

  it('paid is set ONLY when the route said ok', () => {
    // Anything less and a declined card shows a confirmation screen with no
    // way to pay, for an order nobody has been paid for.
    expect(src).toMatch(/if \(payRes\.ok && payData\?\.ok\) \{\s*order\.paid = true;/);
  });

  it('a declined card still reaches the pay-by-link panel', () => {
    // `paid` stays false, so showCard is true and the existing panel renders.
    expect(src).toMatch(/const alreadyPaid = etransferOrder\.paid === true;/);
    expect(src).toMatch(/const showCard = !alreadyPaid &&/);
  });
});

describe('🔴 a declined card SAYS SO on the screen that replaces checkout', () => {
  // The bug this pins, found on the first real decline against Square
  // (GENERIC_DECLINE, ORD-MWZA0AQ4): the message was captured into
  // `formError` — which renders beside the Place order button, on the screen
  // that has just been replaced. So it was set and never seen, and the
  // customer read "Order confirmed · Complete your payment below" with no
  // hint that the card they had just typed was refused. A comment above it
  // claimed it was "shown on the confirmation screen"; it was not. That is a
  // note asserting behaviour the code does not have, for the fifth time.

  it('🔴 THE INVARIANT: no card exit is silent', () => {
    // The rule, not a list of cases — a per-case check only covers the ones
    // somebody remembered, and the forgotten one is the one that costs a
    // round of diagnosis. ORD-MWZB1K99 was exactly that: the gate was
    // `card && cardReady`, so "the form never loaded" was not a case the code
    // had at all, and the order was indistinguishable from an e-Transfer one.
    //
    // Every branch under `paymentMethod === 'card'` must assign payError or
    // set paid. Counted rather than enumerated so a NEW branch has to join.
    const block = chargeBlock();
    expect(block.length).toBeGreaterThan(400);
    expect(block.length).toBeLessThan(3000);

    // Four ways the charge does not happen, each with its own wording.
    const assigns = block.match(/order\.payError = /g) || [];
    expect(assigns.length).toBeGreaterThanOrEqual(4);

    // and the one way it does
    expect(block).toMatch(/order\.paid = true;/);

    // 🔴 No bare `catch {}` — a swallowed throw is the silent exit returning.
    expect(block).not.toMatch(/catch \{\s*\}/);
  });

  it('🔴 a skip that never reaches the server is REPORTED', () => {
    // No request means no log and no error_log row, so the browser holds the
    // only evidence. Three skip paths, plus the unparseable response.
    const block = chargeBlock();
    expect(block).toMatch(/reportCardSkip\('form-not-ready'/);
    expect(block).toMatch(/reportCardSkip\('threw'/);
    // ⚠️ Rewritten in the change that made it false: it required the literal
    // `reportCardSkip('no-token'`, i.e. it pinned the spelling — and the
    // reason Square gave had to be appended to it. The property is unchanged
    // and is now stronger, since the row has to carry that reason.
    expect(block).toMatch(/reportCardSkip\(`no-token: \$\{why\}`/);
    // and the scope is one the public route actually accepts, or every one of
    // these is dropped on the floor with nothing failing
    const route = readFileSync(join(process.cwd(), 'src/app/api/report/route.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(route).toMatch(/ALLOWED_SCOPES = new Set\(\[[^\]]*'card'/);
    expect(src).toMatch(/kind: 'card'/);
  });

  it("🔴 a rejected card repeats Square's OWN reason", () => {
    // "Your card details could not be read" names nothing the customer can
    // act on. Square says which field; the form shows it on the screen that
    // is being replaced, so the confirmation has to say it again.
    const block = chargeBlock();
    expect(block).toMatch(/const why = tok\?\.error \|\|/);
    expect(block).toMatch(/order\.payError = `\$\{why\}/);
  });

  it('⚠️ reporting can never break the confirmation', () => {
    const fn = src.slice(src.indexOf('function reportCardSkip'));
    expect(fn.slice(0, 700)).toMatch(/try \{/);
    expect(fn.slice(0, 700)).toMatch(/\.catch\(\(\) => \{\}\)/);
    expect(fn.slice(0, 700)).not.toMatch(/await /);
  });

  it('🔴 the reason is carried on the ORDER, not in formError', () => {
    // Only the order survives the screen change and the reload.
    const block = chargeBlock();
    expect(block).toMatch(/order\.payError = String\(payData\?\.error/);
    expect(block).not.toMatch(/setFormError\(payData/);
  });

  it('and the confirmation screen renders it', () => {
    // Captured and never displayed is the whole defect; a test that only
    // checked it was captured would have passed throughout.
    expect(src).toMatch(/etransferOrder\.payError &&/);
    expect(src).toMatch(/\{etransferOrder\.payError\}/);
  });

  it('⚠️ never beside a paid order', () => {
    expect(src).toMatch(/!alreadyPaid && etransferOrder\.payError/);
  });

  it('⚠️ says the order is safe, so nobody orders twice', () => {
    // "Declined" alone invites a second attempt, and a duplicate order is
    // worse than an unpaid one.
    const panel = src.slice(src.indexOf('etransferOrder.payError &&'));
    expect(panel.slice(0, 1200)).toMatch(/no need to order again/);
  });
});

describe('🔴 a fixable card keeps them on checkout', () => {
  // Kristine, twice: "if the card is declined it should not proceed on place
  // order. Or order confirmed." Carrying a declined card to the confirmation
  // screen reads as the purchase having gone through, and it puts the card
  // form — the only thing that can correct a mistyped expiry — on the screen
  // they have just left.

  it('🔴 returns BEFORE the confirmation screen is shown', () => {
    const block = chargeBlock();
    const after = src.slice(src.indexOf('if (retryableCard)'));
    expect(block.length).toBeGreaterThan(0);
    expect(after.slice(0, 300)).toMatch(/return;/);
    // and the return is above both the clear and the screen change
    const ret = src.indexOf('if (retryableCard)');
    expect(ret).toBeGreaterThan(-1);
    expect(src.indexOf('setEtransferOrder(order);', ret)).toBeGreaterThan(ret);
    expect(src.indexOf('if (expressMode) clearBuyNow(); else clearCart();', ret)).toBeGreaterThan(ret);
  });

  it('🔴 a retry REUSES the order rather than placing a second', () => {
    // Without this, every attempt at a typo'd expiry date is another order in
    // /admin that somebody has to work out is a duplicate.
    expect(src).toMatch(/const held = placedRef\.current && placedRef\.current\.sig === checkoutSig \? placedRef\.current : null;/);
    expect(src).toMatch(/const res = held \? null : await fetch\('\/api\/orders'/);
  });

  it('🔴 and ANY change to the order discards the hold, not just the total', () => {
    // ⚠️ Keyed on `total` alone until a review caught it: an email corrected
    // after a decline was silently discarded — the screen showing the new
    // address while the row, the receipt and the admin kept the old one — and
    // switching to e-Transfer reused the CARD order, so the database said
    // card while the customer was shown transfer instructions.
    const sig = src.slice(src.indexOf('const checkoutSig = ['), src.indexOf("].join('|');"));
    expect(sig).toMatch(/total\.toFixed\(2\)/);
    expect(sig).toMatch(/form\.paymentMethod/);
    expect(sig).toMatch(/form\.email/);
    // the address decides the shipping quote and the tax
    for (const f of ['address', 'city', 'province', 'postal']) {
      expect(sig, `${f} must invalidate the hold`).toMatch(new RegExp(`form\\.${f}`));
    }
  });

  it('🔴 and the hold is CLEARED, not merely ignored', () => {
    // handleCheckout compares, but the "pay another way" button reads the
    // hold directly — left stale it hands the customer the OLD total and
    // clears a basket they have since added to.
    expect(src).toMatch(/if \(placedRef\.current && placedRef\.current\.sig !== checkoutSig\) holdOrder\(null\);/);
    expect(src).toMatch(/\}, \[checkoutSig\]\);/);
  });

  it('🔴 the way out offers ALL methods, not the card again', () => {
    // `method` picks which panel renders. Carrying 'card' through showed the
    // customer the card panel alone — the one method that had just refused
    // them — on the button promising the others.
    const btn = src.slice(src.indexOf('Pay another way instead') - 1800, src.indexOf('Pay another way instead'));
    expect(btn).toMatch(/method: undefined/);
    expect(btn).not.toMatch(/method: form\.paymentMethod/);
  });

  it('🔴 the one-time effects do not fire again on a retry', () => {
    // One purchase counted twice in the funnel, and a second newsletter
    // signup event, for one order.
    const guard = src.slice(src.indexOf('if (!held) {'), src.indexOf('if (!held) {') + 600);
    expect(guard).toMatch(/funnel\.purchase\(/);
    expect(guard).toMatch(/markSubscribed\(\)/);
  });

  it('⚠️ only a refusal the CUSTOMER can fix holds them', () => {
    // Square unreachable or misconfigured is not mended by retrying a card,
    // and holding them there would be a checkout they cannot finish. The
    // ROUTE decides, via its own isCustomerFixable — deciding again here
    // would be a second copy of that list, free to disagree.
    expect(src).toMatch(/retryableCard = payData\?\.declined === true;/);
    // a form that will never mount is not retryable either
    expect(src).toMatch(/retryableCard = cardStatus === 'loading';/);
  });

  it('🔴 there is a way OUT of the retry', () => {
    // Their bank may simply keep saying no. The order exists and is payable,
    // so they can take it to the other methods without a second order.
    expect(src).toMatch(/Pay another way instead/);
    const btn = src.slice(src.indexOf('Pay another way instead') - 1600, src.indexOf('Pay another way instead'));
    expect(btn).toMatch(/holdOrder\(null\)/);
    expect(btn).toMatch(/setEtransferOrder\(order\)/);
  });

  it('🔴 the button is driven by STATE, not the ref', () => {
    // A ref change renders nothing, so the way out would never appear.
    expect(src).toMatch(/\{heldOrder && \(/);
    // and both are written together, or the two disagree
    // ⚠️ Rewritten in the change that made it false: it pinned the helper's
    // parameter spelling, which moved when the hold grew a signature. The
    // property — both are written through ONE helper, so they cannot
    // disagree — is unchanged and still checked.
    expect(src).toMatch(/const holdOrder = \(v: Held \| null\) => \{\s*placedRef\.current = v;\s*setHeldOrder\(v\);/);
    expect(src).not.toMatch(/placedRef\.current = \{/);
    expect(src).not.toMatch(/setHeldOrder\(\{/);
  });
});

describe('🔴 a paid order is never shown a way to pay', () => {
  it('all three panels are suppressed', () => {
    for (const re of [/const showCard = !alreadyPaid &&/, /const showEtransfer = !alreadyPaid &&/, /const showCrypto = !alreadyPaid &&/]) {
      expect(src).toMatch(re);
    }
  });

  it('and the heading says so', () => {
    expect(src).toMatch(/alreadyPaid \? 'Payment received'/);
  });

  it('⚠️ keyed on `paid === true`, never on the method', () => {
    // An e-Transfer order, a crypto order, a declined card and every order
    // placed before Square went native all still get their instructions.
    expect(src).toMatch(/etransferOrder\.paid === true/);
    expect(src).not.toMatch(/alreadyPaid = .*method === 'card'/);
  });
});

describe('🔴 copy that would become false', () => {
  it('the pay-later warning is dropped for a card charged here', () => {
    // "Your order won't be processed until we receive it" is the opposite of
    // the truth once the card is taken at checkout — and it reappears by
    // itself whenever the native flow is unavailable.
    expect(src).toMatch(/\(form\.paymentMethod === 'card' && !cardReady\) \|\| form\.paymentMethod === 'etransfer'/);
  });

  it('e-Transfer and crypto keep it', () => {
    const i = src.indexOf("Please don&apos;t place an order");
    expect(i).toBeGreaterThan(-1);
    const gate = src.slice(Math.max(0, i - 300), i);
    expect(gate).toMatch(/'etransfer'/);
    expect(gate).toMatch(/'crypto'/);
  });

  it('and says what DOES happen instead', () => {
    expect(src).toMatch(/Your card is charged when you place the order/);
  });
});
