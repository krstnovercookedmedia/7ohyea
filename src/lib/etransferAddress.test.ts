// 🔴 THE E-TRANSFER ADDRESS IS A BANK DEPOSIT ADDRESS, NOT AN INBOX.
//
// Owner, 2026-10-09: *"I got a new business account and we're going to have to
// send out an email with the new etransfer email asap and change the website
// etransfer checkout"*. Asked directly whether the public contact address moved
// with it — the two had been the same string for the life of the store — the
// answer was *"Just the payment one"*.
//
// 🔑 So `SITE.etransferEmail` and `SITE.contactEmail` now mean different
// things, and the latent bug that was invisible while they matched became real:
// TWO call sites asking the customer to *write to us* reached for the payment
// address. Pointed at an auto-deposit address nobody opens, that is a crypto
// payment that never gets confirmed — money sent, order stuck, and nothing
// failing anywhere to say so.
//
// The rule this file pins: **money goes to `etransferEmail`, messages go to
// `contactEmail`.** It is not greppable from either constant's name, and the
// two were interchangeable for long enough that the next reader will assume
// they still are.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SITE } from '../config/site';

const SRC = new URL('../', import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, SRC), 'utf8');

/** Prose here names both constants while explaining which is which, so a raw
 *  match reads the explanation as the thing explained. `noComments()` again —
 *  see CLAUDE.md, where this is now recorded nine times. */
const noComments = (s: string) =>
  s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Slice between two anchors, asserting both were found and that the window is
 *  small enough to be the thing meant. A missing anchor gives `indexOf` -1 and
 *  a slice that silently covers half the file, which passes against anything —
 *  this repo has shipped that mistake four times. */
function between(src: string, from: string, to: string, max = 2500) {
  const a = src.indexOf(from);
  expect(a, `anchor not found: ${from}`).toBeGreaterThan(-1);
  const b = src.indexOf(to, a + from.length);
  expect(b, `closing anchor not found: ${to}`).toBeGreaterThan(a);
  const slice = src.slice(a, b);
  expect(slice.length, `window too wide to be ${from}`).toBeLessThan(max);
  return slice;
}

describe('the two addresses are distinct jobs', () => {
  it('both are real addresses', () => {
    // Vacuous-guard: an empty constant would satisfy every assertion below.
    expect(SITE.etransferEmail).toMatch(/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i);
    expect(SITE.contactEmail).toMatch(/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i);
  });

  it('the payment address is the business account, not the old shared one', () => {
    // The whole point of the 2026-10-09 change. A revert here sends customers'
    // money to an account the owner has moved off, and nothing else would say
    // so — an e-Transfer to a closed auto-deposit address simply bounces days
    // later, to the customer, not to us.
    expect(SITE.etransferEmail).toBe('support@emberpeaks.ca');
  });

  it('the contact address did NOT move with it', () => {
    // Asked and answered. Changing this one silently redirects the contact
    // page, the wholesale form, COA requests and the Reply-To on every
    // outgoing email into a bank deposit inbox.
    expect(SITE.contactEmail).toBe('7ohyea@gmail.com');
  });
});

describe('money goes to the payment address', () => {
  const cart = noComments(read('app/cart/page.tsx'));

  it('the e-Transfer panel sends the customer to the payment address', () => {
    // ⚠️ The mirror of the crypto rule below. A sweep that "tidied" every
    // address on this page onto contactEmail would take the payments with it.
    const panel = between(cart, 'Pay by Interac e-Transfer', 'Message / reference');
    expect(panel).toMatch(/value=\{SITE\.etransferEmail\}/);
    expect(panel).not.toMatch(/value=\{SITE\.contactEmail\}/);
  });

  it('the payment-method picker names the payment address', () => {
    // ⚠️ The cap was 300 and the entry is now ~1000: on 2026-10-09 the `sub`
    // went from a one-line template string to JSX, because the owner asked for
    // the address in bold with a "NEW" chip. The window guard REFUSED rather
    // than quietly widening, which is what it is for — the property below is
    // unchanged and still checked, only the entry it lives in got longer.
    // Raised to what the entry actually measures, not to a round number.
    const picker = between(cart, "id: 'etransfer' as PaymentMethod", 'Icon: IconTransfer', 1500);
    expect(picker).toMatch(/SITE\.etransferEmail/);
  });

  it('the order-confirmation email fills its token from the payment address', () => {
    const emails = noComments(read('lib/orderEmails.ts'));
    // ⚠️ The closing anchor is CODE, not the comment that reads as the obvious
    // divider — `noComments()` strips it, so anchoring there failed against
    // perfectly correct source. Anchor on something that survives the strip.
    //
    // ⚠️ Re-anchored 2026-12-14: it closed on `const payUrl`, which the pay
    // link's removal deleted, so it failed against correct source — the second
    // time this one assertion has been broken by its own anchor rather than by
    // the property it checks. `const cardOnPage` is the next declaration and
    // is load-bearing in its own right (`cardOnPageEmail.test.ts` pins its
    // exact spelling), so it cannot quietly vanish the same way.
    const block = between(emails, "payment_method === 'etransfer'", 'const cardOnPage', 1200);
    expect(block).toMatch(/etransferEmail:\s*SITE\.etransferEmail/);
  });
});

describe('"email us" goes to the contact address', () => {
  // 🔴 These two are the bug the divergence exposed. Both ask the customer to
  // send a MESSAGE, and both read `etransferEmail` because the strings matched.
  it('the cart\'s crypto block asks them to write to the contact address', () => {
    const cart = noComments(read('app/cart/page.tsx'));
    const crypto = between(cart, 'Email confirmation to', '/>', 200);
    expect(crypto).toMatch(/SITE\.contactEmail/);
    expect(
      crypto,
      'A crypto customer is being told to email the bank deposit address. ' +
        'Nobody opens it, so their payment is never confirmed.',
    ).not.toMatch(/SITE\.etransferEmail/);
  });

  it('the crypto order email asks them to write to the contact address', () => {
    const emails = noComments(read('lib/orderEmails.ts'));
    const crypto = between(emails, 'Complete your crypto payment', '</div>', 900);
    expect(crypto).toMatch(/SITE\.contactEmail/);
    expect(crypto).not.toMatch(/SITE\.etransferEmail/);
  });
});
