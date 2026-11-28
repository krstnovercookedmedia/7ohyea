import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { createOrderSchema } from './schemas';
import { SIGNUP_BENEFIT, SIGNUP_FINE_PRINT } from './signupCopy';

/**
 * The newsletter opt-in at checkout.
 *
 * A buyer is the most valuable audience the store has, and until this existed
 * they reached the list only by separately finding the subscribe box on the
 * home page — so the proven customers were the ones NOT on it.
 *
 * 🔴 Nearly every assertion here is really one property: **an unticked box
 * must not be able to subscribe anybody.** Canada's anti-spam law requires
 * express consent, a pre-ticked box is not consent under it, and the penalties
 * are real. This is the half of that which software can enforce.
 */

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const CART = read('../app/cart/page.tsx');
const ROUTE = read('../app/api/orders/route.ts');

describe('the schema', () => {
  const base = {
    email: 'buyer@example.com',
    items: [{ id: 'cherry-30', qty: 1, pack: 1 }],
  };

  it('accepts a real boolean', () => {
    expect(createOrderSchema.safeParse({ ...base, subscribe: true }).success).toBe(true);
    expect(createOrderSchema.safeParse({ ...base, subscribe: false }).success).toBe(true);
  });

  it('🔴 refuses a truthy STRING', () => {
    // `z.coerce.boolean()` would turn "false" into true — every string but the
    // empty one is truthy — so a client sending the box's value as text would
    // subscribe people who left it unticked.
    for (const v of ['true', 'false', 'yes', '1', 1, 'on']) {
      expect(createOrderSchema.safeParse({ ...base, subscribe: v }).success,
        `subscribe: ${JSON.stringify(v)} should be refused`).toBe(false);
    }
  });

  it('is optional, so an older cart bundle still checks out', () => {
    // A deployed browser can be holding the previous JS for a while.
    expect(createOrderSchema.safeParse(base).success).toBe(true);
  });
});

describe('the checkout form', () => {
  it('🔴 the box starts UNTICKED', () => {
    const src = noComments(CART);
    expect(src).toMatch(/subscribe:\s*false/);
    // 🔴 Controlled, never `defaultChecked`. State that starts false plus a
    // controlled `checked` makes "unticked" true by construction rather than
    // by anyone remembering to keep it that way.
    expect(src).toMatch(/checked=\{form\.subscribe\}/);
    expect(src, 'defaultChecked would decouple the box from the state')
      .not.toMatch(/defaultChecked/);
  });

  it('🔴 sends a real boolean, not a truthy string', () => {
    const src = noComments(CART);
    expect(src).toMatch(/subscribe:\s*form\.subscribe === true/);
  });

  it('⚠️ promises nothing the home-page panel does not', () => {
    // The newsletter welcome email is already pinned against inventing a
    // discount. The same rule applies harder here, because this sentence is
    // read at the moment of purchase: a "10% off" promised at checkout is a
    // cost the owner never agreed to.
    const src = noComments(CART);
    const at = src.indexOf('name="subscribe"');
    expect(at).toBeGreaterThan(-1);
    const label = src.slice(at, at + 900);
    // The words live in signupCopy.ts (one string for six surfaces), so the
    // label must render THOSE — and the strings themselves are checked, which
    // is where a "10% off" would now be typed.
    expect(label).toMatch(/\{SIGNUP_BENEFIT\}/);
    expect(label).toMatch(/\{SIGNUP_FINE_PRINT\}/);
    for (const text of [label, SIGNUP_BENEFIT, SIGNUP_FINE_PRINT]) {
      expect(text).not.toMatch(/%\s*off/i);
      expect(text).not.toMatch(/use code/i);
      expect(text).not.toMatch(/first order/i);
      // Owner-approved 2026-11-28 brief: no offer of any kind for opting in.
      expect(text).not.toMatch(/\bdeals?\b|discount|\bcodes?\b|\bpromos?\b|\boffers?\b/i);
    }
    // And it states the way out, which is what makes the ask fair.
    expect(SIGNUP_FINE_PRINT).toMatch(/unsubscribe/i);
  });

  it('⚠️ the whole line is the hit target, not just the 18px box', () => {
    // ~99% of traffic is a phone and a bare checkbox is well under the 44px
    // guideline. A tickbox that is hard to hit reads as one that is broken.
    const at = noComments(CART).indexOf('name="subscribe"');
    const before = noComments(CART).slice(Math.max(0, at - 700), at);
    expect(before).toMatch(/<label/);
  });
});

describe('the orders route', () => {
  const src = noComments(ROUTE);

  it('🔴 honours ONLY an explicit true', () => {
    // `if (body.subscribe)` would be satisfied by any truthy value that got
    // past the schema, and by a future schema change that relaxed it.
    expect(src).toMatch(/body\.subscribe === true/);
  });

  it('🔴 keeps a returning customer\'s original signup date', () => {
    // A plain upsert rewrites `subscribed_at` on every order, quietly
    // restating a two-year subscriber as new this week — and those rows feed
    // the growth counters and the digest. Same reasoning as the bulk import.
    const at = src.indexOf('body.subscribe === true');
    const block = src.slice(at, at + 1200);
    expect(block).toMatch(/ignoreDuplicates:\s*true/);
    expect(block).toMatch(/onConflict:\s*'email'/);
  });

  it('records the provenance as checkout', () => {
    // Beside signup and import. The counters read `!== 'import'`, so this
    // correctly counts as a real signup — which it is.
    const at = src.indexOf('body.subscribe === true');
    expect(src.slice(at, at + 1200)).toMatch(/source:\s*'checkout'/);
  });

  it('🔴 normalises the address, so one person is not two rows', () => {
    // `subscribers.email` is unique and compared case-sensitively, so
    // `Bob@…` beside an existing `bob@…` is a second row for one person:
    // every campaign twice, and unsubscribing removes only the copy they
    // clicked. `/api/subscribe` lowercases via the schema; this path does not
    // go through that schema, so it must do it itself.
    const at = src.indexOf('body.subscribe === true');
    expect(src.slice(at, at + 400)).toMatch(/toLowerCase\(\)/);
  });

  it('🔴 can never fail the order', () => {
    // The money and the stock are committed by this point. A throw here would
    // tell the customer their order did not go through, and a 500 after a
    // successful insert is the worst answer checkout can give.
    const at = src.indexOf('body.subscribe === true');
    const block = src.slice(at, src.indexOf('if (discount)', at));
    expect(block).toMatch(/try\s*\{/);
    expect(block).toMatch(/catch/);
    expect(block).toMatch(/reportError\(\s*'orders\.subscribe_unsaved'/);
    // It reports but never returns — a `return` here is an aborted checkout.
    expect(block).not.toMatch(/\breturn\s+NextResponse/);
  });

  it('⚠️ sends no welcome email of its own', () => {
    // They are already getting an order confirmation, and checkout already
    // fires two sends back to back against Resend's 2-per-second limit — the
    // throttling that made receipts go missing. A third send per checkout
    // would make the problem this store has actually had worse.
    const at = src.indexOf('body.subscribe === true');
    const block = src.slice(at, src.indexOf('if (discount)', at));
    expect(block).not.toMatch(/sendEmail/);
  });

  it('🔴 survives a database without the source column', () => {
    // Every migration here is applied by hand. A feature that stays inert
    // until somebody remembers gets reported as broken, so the row matters
    // more than its provenance.
    const at = src.indexOf('body.subscribe === true');
    const block = src.slice(at, src.indexOf('if (discount)', at));
    const upserts = [...block.matchAll(/upsert\(/g)];
    expect(upserts.length, 'no retry without the optional column').toBe(2);
  });
});
