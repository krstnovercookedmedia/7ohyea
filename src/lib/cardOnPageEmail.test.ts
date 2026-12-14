import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { orderPlacedEmail } from './orderEmails';
import { PRODUCTS } from './products';
import { cardBlock } from './paidOrderEmail.test';

const cart = readFileSync(new URL('../app/cart/page.tsx', import.meta.url), 'utf8');
const route = readFileSync(new URL('../app/api/orders/route.ts', import.meta.url), 'utf8');

/** ⚠️ Twelfth time in this repo: these files explain the bug in prose. */
function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const cartCode = noComments(cart);
const routeCode = noComments(route);

const base = {
  order_number: 'ORD-TEST1234',
  name: 'Andrew Fisher',
  items: [{ id: PRODUCTS[0].id, qty: 1, pack: 1 }],
  subtotal: 24, shipping: 25, tax: 3.76, total: 52.76,
  address: { street: '7777 Ethel St', city: 'Niagara Falls', province: 'ON', postal: 'L2H 2M9' },
  notes: '',
};

describe('a card charged on our own page is never asked to pay again', () => {
  it('🔴 sends NO pay button or pay link', async () => {
    // The live hazard this exists for: the order email leaves before the
    // charge is attempted, so a customer who HAS already been charged could
    // open it, tap through to Square's hosted invoice and pay the same order
    // twice — correct amount shown, nothing stopping them. ORD-MX43GYR5.
    const { html } = await orderPlacedEmail(
      { ...base, payment_method: 'card', card_on_page: true }, PRODUCTS,
    );
    expect(html).not.toMatch(/Pay \$[\d.]+ by card/);
    expect(html).not.toMatch(/\/pay"/);
    expect(html).not.toMatch(/Complete your card payment/);
  });

  it('says the payment is being confirmed, and promises a receipt', async () => {
    const { html } = await orderPlacedEmail(
      { ...base, payment_method: 'card', card_on_page: true }, PRODUCTS,
    );
    expect(html).toMatch(/being confirmed/i);
    expect(html).toMatch(/receipt/i);
  });

  it('🔴 does NOT claim the payment succeeded', async () => {
    // Nobody knows yet — the charge is still in flight when this is written.
    // Claiming success here is the same false statement in the other
    // direction, and a declined card would have been told it was paid for.
    const { html } = await orderPlacedEmail(
      { ...base, payment_method: 'card', card_on_page: true }, PRODUCTS,
    );
    expect(html).not.toMatch(/Payment received/i);
    expect(html).not.toMatch(/payment (has )?(landed|succeeded|confirmed\b)/i);
  });

  it('drops "Complete your payment to confirm it" from the opening line', async () => {
    // It asks for an action the customer has already taken.
    const { html } = await orderPlacedEmail(
      { ...base, payment_method: 'card', card_on_page: true }, PRODUCTS,
    );
    expect(html).not.toMatch(/Complete your payment to confirm it/);
    expect(html).toMatch(/your order is placed/);
  });
});

describe('every other path is untouched', () => {
  it('🔴 a card order WITHOUT the flag still gets its payment instructions', async () => {
    // False is the safe default: a store with no card charging, or a customer
    // whose charge failed, still needs telling that the order is unpaid and
    // what it costs. This is the mutation that would strand them.
    //
    // ⚠️ Rewritten 2026-12-14 in the change that removed the pay LINK, per the
    // standing rule. It read `/Pay \$52\.76 by card/`, i.e. it pinned the
    // button. The property — the flag's false branch is the one that asks for
    // payment — is unchanged and still checked.
    const { html } = await orderPlacedEmail(
      { ...base, payment_method: 'card' }, PRODUCTS,
    );
    expect(html).toMatch(/Complete your card payment/);
    // 🔴 Scoped to the block, not the whole email: the summary table carries
    // its own "Total $X CAD" row, which satisfies a whole-email match while
    // the instructions have lost the figure. Mutation-verified.
    expect(cardBlock(html)).toMatch(/\$52\.76 CAD/);
    // And it is still the branch the flag SWITCHES AWAY FROM — the two must
    // not quietly converge on one wording once the button is gone.
    expect(html).not.toMatch(/being confirmed/);
  });

  it('🔴 the branch STRUCTURALLY cannot fire for anything but card', () => {
    // Asserted on the source as well as on behaviour, because the e-Transfer
    // path fetches its payment settings over the network — so a behavioural
    // test of it is slow here and says nothing on a machine with no Supabase.
    // This holds regardless.
    const src = noComments(readFileSync(new URL('./orderEmails.ts', import.meta.url), 'utf8'));
    expect(src).toMatch(/const cardOnPage = o\.payment_method === 'card' && o\.card_on_page === true/);
  });

  it('🔴 e-Transfer is completely unaffected, flag or no flag', async () => {
    // There the two emails are genuinely sequential — instructions, then
    // confirmation hours or days later — and the first is still TRUE when the
    // second lands. Only the card path sends something false on arrival.
    // ⚠️ Slow on purpose: this path reads the live e-Transfer settings and
    // waits out its timeout in the sandbox. Worth the seconds — it is the
    // payment method most of this store's money arrives by.
    const plain = await orderPlacedEmail({ ...base, payment_method: 'etransfer' }, PRODUCTS);
    const flagged = await orderPlacedEmail(
      { ...base, payment_method: 'etransfer', card_on_page: true }, PRODUCTS,
    );
    expect(flagged.html).toBe(plain.html);
    expect(flagged.subject).toBe(plain.subject);
  }, 30000);

  it('🔴 crypto is unaffected too', async () => {
    const plain = await orderPlacedEmail({ ...base, payment_method: 'crypto' }, PRODUCTS);
    const flagged = await orderPlacedEmail(
      { ...base, payment_method: 'crypto', card_on_page: true }, PRODUCTS,
    );
    expect(flagged.html).toBe(plain.html);
  });

  it('an already-paid order still gets the receipt, flag or no flag', async () => {
    // The paid branch runs before the method branch and must keep doing so.
    const { subject, html } = await orderPlacedEmail(
      { ...base, payment_method: 'card', payment_status: 'paid', card_on_page: true }, PRODUCTS,
    );
    expect(subject).toMatch(/Payment received/);
    expect(html).not.toMatch(/Pay \$[\d.]+ by card/);
  });
});

describe('the flag reaches the email', () => {
  it('🔴 the cart sends it, gated on the form having mounted', async () => {
    // Ungated, a customer whose card form never loaded would be told their
    // payment is being confirmed when nothing is charging it.
    expect(cartCode).toMatch(/card_on_page: form\.paymentMethod === 'card' && cardReady/);
  });

  it('🔴 the route checks the client claim against its own config', async () => {
    // The cart is the only thing that knows its form really mounted, so the
    // claim has to come from there — but it may only ever be narrowed by the
    // server, never widened by a crafted request.
    expect(routeCode).toMatch(/card_on_page\?: unknown/);
    expect(routeCode).toMatch(/=== true/);
    expect(routeCode).toMatch(/squareConfig\(\)\.configured/);
    expect(routeCode).toMatch(/paymentMethod === 'card'/);
  });

  it('🔴 and passes it on to the email', async () => {
    // Computed and then dropped is the same as never computed: the button
    // comes back and nothing fails.
    expect(routeCode).toMatch(/card_on_page: cardOnPage/);
  });

  it('is read defensively, never added to the order schema', async () => {
    // It changes email wording only. A malformed value must not 400 a real
    // sale — the `attribution` rule.
    const schemas = noComments(readFileSync(new URL('./schemas.ts', import.meta.url), 'utf8'));
    const order = schemas.slice(schemas.indexOf('createOrderSchema'), schemas.indexOf('createOrderSchema') + 2000);
    expect(order).not.toMatch(/card_on_page/);
  });
});
