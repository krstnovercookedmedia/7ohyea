// A paid order is never asked to pay.
//
// 🔴 THIS WAS LIVE. `orderPlacedEmail` branched on `payment_method` and never
// read `payment_status`, while `/api/admin/order-email` — which rebuilds this
// email from the order row — already selected that column for a different
// check. So pressing Resend on an order that was ALREADY PAID sent a
// "Pay $X by card →" button, or the e-Transfer address and its security
// question, for money the store had received. Resend is usually pressed when a
// customer is confused, so it answered confusion by asking them to pay twice.
//
// 🔑 It is also the receipt a charged-at-checkout card order needs — the one
// Kyle asked for on 2026-11-24 — and it is portable to whichever processor is
// settled on, because it says nothing about how the money arrived.
//
// ⚠️ These are FUNCTIONAL, not greps: the paid branch returns before the
// e-Transfer path's `getEtransferPayment(createServiceClient())`, so it needs
// no database. An unpaid e-Transfer order is deliberately NOT exercised here
// for that reason — `emailLog.test.ts` covers that path.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { orderPlacedEmail } from './orderEmails';
import { PRODUCTS } from './products';

/**
 * The card instruction block ALONE.
 *
 * 🔴 A whole-email match for the amount is satisfied by the summary table's
 * own "Total $X CAD" row, so an assertion written that way passes while the
 * instructions have lost the figure entirely — caught by mutation on
 * 2026-12-14, the day the pay link was removed and the amount became the one
 * value the customer carries to the payment page by hand.
 */
export function cardBlock(html: string): string {
  const at = html.indexOf('Complete your card payment');
  if (at === -1) return '';
  const end = html.indexOf('</div>', at);
  return html.slice(at, end === -1 ? undefined : end);
}

const base = {
  order_number: 'ORD-TEST123',
  name: 'Jane Doe',
  items: [{ id: 'orange-50', qty: 1, pack: 5 }],
  subtotal: 36, shipping: 12, tax: 5.76, total: 53.76,
  address: { street: '1 Main St', city: 'Nanaimo', province: 'BC', postal: 'V9T 5V3' },
  notes: '',
};

const PAY_PROMPTS = [
  /Pay \$/i,
  /Complete your card payment/i,
  /Complete your crypto payment/i,
  /Complete your payment/i,
  /security question/i,
  /\/pay/,
];

describe('a paid order gets a receipt, not a bill', () => {
  for (const method of ['card', 'crypto', 'etransfer']) {
    it(`🔴 ${method}: paid — no payment prompt of any kind`, async () => {
      const { subject, html } = await orderPlacedEmail(
        { ...base, payment_method: method, payment_status: 'paid' },
        PRODUCTS,
      );
      for (const re of PAY_PROMPTS) {
        expect(html, `a paid ${method} order was asked to pay: ${re}`).not.toMatch(re);
      }
      expect(subject).toMatch(/Payment received/i);
      expect(html).toMatch(/Payment received/i);
      // The order's own facts still have to be there — a receipt that drops
      // the items or the address is not a receipt.
      expect(html).toContain('ORD-TEST123');
      expect(html).toContain('53.76');
      expect(html).toContain('Nanaimo');
    });
  }

  it('🔴 runs BEFORE the method branch, so a paid e-Transfer order is covered', async () => {
    // Placed after it, an e-Transfer order would still render the editable
    // template carrying the address and the security question. That is the
    // worst case of this bug: it names a password for a transfer already sent.
    const { html } = await orderPlacedEmail(
      { ...base, payment_method: 'etransfer', payment_status: 'paid' },
      PRODUCTS,
    );
    expect(html).not.toContain('@');
    expect(html).not.toMatch(/e-?Transfer/i);
  });

  it('is case-insensitive about the stored status', async () => {
    const { subject } = await orderPlacedEmail(
      { ...base, payment_method: 'card', payment_status: 'PAID' },
      PRODUCTS,
    );
    expect(subject).toMatch(/Payment received/i);
  });
});

describe('an unpaid order is untouched', () => {
  it('🔴 a pending card order still gets its payment instructions', async () => {
    // The whole point of the original email. If this block ever goes quiet,
    // every card customer is left with nothing in their inbox telling them
    // the order is unpaid or what it costs.
    //
    // ⚠️ Rewritten 2026-12-14 in the change that removed the pay LINK, per the
    // standing rule. It read `/Pay \$/` and `/\/pay/`, i.e. it pinned the
    // button. The property — an unpaid order is still told how to pay, and
    // for how much — is unchanged and still checked here.
    const { subject, html } = await orderPlacedEmail(
      { ...base, payment_method: 'card', payment_status: 'pending' },
      PRODUCTS,
    );
    expect(subject).toMatch(/Order received/i);
    expect(html).toMatch(/Complete your card payment/);
    expect(cardBlock(html)).toMatch(/\$53\.76 CAD/);
  });

  it('a card order with NO status is treated as unpaid', async () => {
    // Orders predating the column, and any caller that does not select it.
    // Erring the other way would tell an unpaid customer they were done.
    const { subject, html } = await orderPlacedEmail(
      { ...base, payment_method: 'card' },
      PRODUCTS,
    );
    expect(subject).toMatch(/Order received/i);
    expect(html).toMatch(/Complete your card payment/);
    expect(cardBlock(html)).toMatch(/\$53\.76 CAD/);
  });

  it('a pending crypto order still gets its wallet instructions', async () => {
    const { html } = await orderPlacedEmail(
      { ...base, payment_method: 'crypto', payment_status: 'pending' },
      PRODUCTS,
    );
    expect(html).toMatch(/Complete your crypto payment/i);
  });
});

describe('the customer values are escaped', () => {
  it('a name carrying markup cannot break the receipt', async () => {
    const { html } = await orderPlacedEmail(
      { ...base, name: '<script>x</script>', payment_method: 'card', payment_status: 'paid' },
      PRODUCTS,
    );
    expect(html).not.toContain('<script>');
  });
});

describe('the resend route can actually see the status', () => {
  it('🔴 selects payment_status', () => {
    // Dropped from the select, every resent confirmation reverts to asking for
    // money — the bug, back, with every assertion above still passing.
    const route = readFileSync(
      join(process.cwd(), 'src/app/api/admin/order-email/route.ts'), 'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const cols = /const COLUMNS = '([^']+)'/.exec(route);
    expect(cols, 'no COLUMNS list found').toBeTruthy();
    expect(cols![1].split(',').map(s => s.trim())).toContain('payment_status');
  });
});
