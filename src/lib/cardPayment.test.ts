// The card payment screen asks for the AMOUNT and nothing else.
//
// 🔴 Why this file exists. The card block used to show a "Note / memo" field
// pre-filled with the order number, and a paragraph insisting the customer paste
// it there and put nothing else in it. That was written on the assumption that
// Square's hosted payment link has a note field. **It does not.** So the
// storefront was instructing the customer to do something the payment page gives
// them no way to do — which reads as our own screen being wrong, and is worse
// than saying nothing.
//
// Removed on the client's word, 2026-09-09: "for credit card checkout we can
// remove the order #. There's no place to put the order number on the credit
// card site and it's been fine so far figuring out who's who since the name on
// credit card almost always matches the order."
//
// ⚠️ The reason a test guards it rather than a comment alone: CLAUDE.md carried
// the opposite instruction for weeks ("the note field is the only thing tying a
// payment back to an order"), and that reasoning is *persuasive* — a later
// reader who has not been told there is no field will re-derive it and put the
// field back. The counter-argument is not "we decided we don't need the
// reference", it is "there is nowhere to put it", and that does not change until
// Square's Payment Links API is available (see CLAUDE.md → Payments).
//
// What is NOT in scope here: e-Transfer and crypto still carry the order number,
// they have real fields for it, and the tests below assert that on purpose so
// this removal cannot quietly spread to the paths where it does work.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const cart = readFileSync(new URL('../app/cart/page.tsx', import.meta.url), 'utf8');
const button = readFileSync(new URL('../components/PayByCardButton.tsx', import.meta.url), 'utf8');
/** Both files carry prose about the removed field; matching raw text would read
 *  the explanation as the thing being explained. Same guard as cron.test.ts. */
const code = (s: string) =>
  s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** The card block, from its heading to the Pay button that closes it. */
const cardBlock = (() => {
  const src = code(cart);
  const from = src.indexOf('Pay by credit card');
  const to = src.indexOf('<PayByCardButton', from);
  expect(from, 'the card block moved — this slice is measuring nothing').toBeGreaterThan(-1);
  expect(to).toBeGreaterThan(from);
  return src.slice(from, to);
})();

describe('the card screen asks for the amount only', () => {
  it('🔴 has no note / memo field', () => {
    // There is no such field on the payment page to paste into.
    expect(cardBlock).not.toMatch(/Note\s*\/\s*memo/i);
    expect(cardBlock).not.toMatch(/CopyField[^/]*orderNumber/);
  });

  it('🔴 does not tell the customer to write the order number anywhere', () => {
    expect(cardBlock).not.toMatch(/note field/i);
    expect(cardBlock).not.toMatch(/only your order number/i);
    // …nor by another name. "memo", "reference" and "description" are the words
    // a rewrite would reach for next.
    // [\s\S] rather than the `s` flag — this tsconfig targets below es2018 and
    // `tsc` rejects the flag outright, so the build fails rather than the test.
    expect(cardBlock).not.toMatch(/order number[\s\S]{0,40}(memo|reference|description)/i);
  });

  it('still shows the amount, which IS customer-entered', () => {
    // Square's hosted link takes the amount from the customer, so this one field
    // is load-bearing: a wrong amount is an underpayment to chase. Removing the
    // note field must not take this with it.
    expect(cardBlock).toMatch(/<CopyField label="Amount"/);
  });

  it('🔴 names the vendor BEFORE the customer leaves for the payment page', () => {
    // Client, 2026-09-09: "You'll be taken to a secure payment page with vendor
    // labeled Ember Peaks Inc — you can highlight the ember peaks inc." An
    // unfamiliar company name on a payment screen is a moment of doubt that
    // loses the sale on the spot, so it is stated in the intro rather than only
    // in the note below, which is about the statement days later.
    const intro = cardBlock.slice(0, cardBlock.indexOf('<CopyField'));
    expect(intro, 'the vendor name is not in the intro paragraph').toMatch(/Ember Peaks Inc\./);
    // Highlighted, and with an explicit colour: the paragraph is --ink-3, so a
    // bare <strong> is only bold grey and does not read as a highlight.
    expect(intro).toMatch(/<strong style=\{\{ color: 'var\(--ink\)' \}\}>Ember Peaks Inc\.<\/strong>/);
  });

  it('still warns that the CARD STATEMENT carries that name too', () => {
    // A separate fact from the one above, and the one with money attached: an
    // unrecognised line on a statement weeks later is how a real payment becomes
    // a chargeback. The note was narrowed to this when the intro took over
    // naming the payment page — narrowed, not deleted.
    const note = cardBlock.slice(cardBlock.indexOf('var(--warn-bg)'));
    expect(note, 'the statement warning is gone').toMatch(/card statement/i);
    // Still inside the amber panel, not demoted to body copy.
    expect(cardBlock).toMatch(/var\(--warn-bg\)/);
  });

  it('does not state the same sentence twice', () => {
    // The intro and the note both concern "Ember Peaks Inc.", so the risk is the
    // note being left whole and reading as a repeat 100px later — the trap the
    // Ship modal notes in CLAUDE.md. They must describe different moments: the
    // payment PAGE above, the card STATEMENT below.
    const note = cardBlock.slice(cardBlock.indexOf('var(--warn-bg)'));
    expect(note).not.toMatch(/secure payment page/i);
    expect(cardBlock.match(/Ember Peaks Inc\./g)?.length ?? 0).toBe(1);
  });
});

describe('the Pay button', () => {
  it('🔴 copies the amount, not the order number', () => {
    // The order number was the copied value because nobody can retype it from
    // memory. True, and irrelevant with no field to paste it into; the amount is
    // now the only value keyed in by hand.
    expect(code(button)).toMatch(/writeText\(amount\.toFixed\(2\)\)/);
    // ⚠️ Narrowed to the CLIPBOARD in the change that gave this component an
    // `orderNumber` prop (2026-12-05), per the standing rule that a test
    // asserting removed behaviour is rewritten rather than left to go red and
    // then unread. It used to ban the string anywhere in the file, which was a
    // fair proxy while the order number had no legitimate use here at all; the
    // property it was for — the customer is never asked to carry the reference
    // onto Square's page, because there is nowhere to put it — is unchanged
    // and is checked harder below.
    expect(code(button)).not.toMatch(/writeText\([^)]*orderNumber/);
  });

  it('🔴 the order number is in the URL and NOWHERE a customer is asked to type it', () => {
    // The prop exists so `/pay` can look the order up — check it is already
    // paid, and mint a link with the amount filled in. It must not come back
    // as a value on screen: Square's hosted page still has no note field, so
    // an instruction to enter it is one the customer cannot follow, which
    // reads as our own screen being broken.
    expect(code(button)).toMatch(/\/pay\?order=\$\{encodeURIComponent\(orderNumber\)\}/);
    expect(code(button)).not.toMatch(/<CopyField[^>]*orderNumber/);
    expect(code(button)).not.toMatch(/note|memo|reference/i);
    // Threaded from the cart, or the link carries no order and the whole
    // already-paid check is switched off with nothing failing.
    expect(code(cart)).toMatch(/<PayByCardButton amount=\{[^}]+\}\s+orderNumber=\{[^}]+\}\s*\/>/);
  });

  it('🔴 builds the pay URL ONCE, for all three routes out of the component', () => {
    // `window.open`, the same-tab fallback and the real `href` must agree.
    // Three copies is the `trackingUrl()` failure on the control whose entire
    // job is reaching the payment page, and the copy that drifts is the one
    // used least — the no-JS anchor nobody tests by hand.
    const c = code(button);
    expect(c.match(/\/pay\?order=/g)?.length ?? 0).toBe(1);
    expect(c).toMatch(/window\.open\(href, '_blank'\)/);
    expect(c).toMatch(/window\.location\.href = href;/);
    expect(c).toMatch(/href=\{href\}/);
  });

  it('copies unformatted digits, for a number field', () => {
    // `$47.53 CAD` pasted into Square's amount box is rejected or silently
    // mangled. The CopyField above keeps the `$…CAD` display form for reading;
    // the clipboard value is what gets pasted.
    expect(code(button)).not.toMatch(/writeText\([^)]*\$/);
    expect(code(button)).not.toMatch(/writeText\([^)]*CAD/);
  });

  it('🔴 still opens the tab itself, and still only falls back', () => {
    // Unchanged by this edit and easy to break while editing around it: the
    // amount is still lost off screen when an in-app browser reuses the view, so
    // window.open stays explicit — called synchronously, without 'noopener', and
    // with the same-tab navigation reached only when the open was refused.
    // ⚠️ Reads the shared `href` since 2026-12-05 — it used to pin the literal
    // `'/pay'`, i.e. it pinned the SPELLING. The property (the open is
    // explicit, synchronous and the only thing that happens on success) is
    // unchanged and still checked.
    expect(code(button)).toMatch(/window\.open\(href, '_blank'\)/);
    expect(code(button)).not.toMatch(/noopener'\s*\)/);
    expect(code(button)).toMatch(/if \(!opened\) window\.location\.href/);
    // The copy must stay AFTER the open and unawaited, or the popup blocker
    // kills the tab.
    expect(code(button).indexOf('window.open')).toBeLessThan(code(button).indexOf('writeText'));
  });
});

describe('e-Transfer and crypto are NOT affected', () => {
  it('e-Transfer still carries the order number in its message field', () => {
    // Interac has a real message field, so the reference genuinely arrives — and
    // it is the only thing that matches a transfer to an order. This removal is
    // about one payment page's missing field, not about the reference mattering
    // less.
    expect(code(cart)).toMatch(/<CopyField label="Message \/ reference"/);
    expect(code(cart)).toMatch(/ONLY your order number in the message/i);
  });

  it('crypto still shows the order number', () => {
    // Emailed alongside the transfer, per the crypto block.
    const src = code(cart);
    const at = src.indexOf('CRYPTO_WALLETS');
    expect(src.slice(at)).toMatch(/order number/i);
  });
});
