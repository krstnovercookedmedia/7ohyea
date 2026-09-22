import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { useCart } from './cart';

/**
 * "Buy it now" is an express purchase of ONE item.
 *
 * It used to call addItem() and navigate to checkout, so it bought whatever was
 * already in the cart as well — the opposite of what the button says. Replacing
 * the cart instead would be worse: it would silently discard a basket someone
 * had spent time building. So the express line is kept separate.
 */
const reset = () => useCart.setState({ items: [], buyNow: null });

describe('the express line is separate from the cart', () => {
  beforeEach(reset);

  it('does not touch the cart', () => {
    const { addItem, startBuyNow } = useCart.getState();
    addItem('orange-50', 2, 1);
    startBuyNow('lime-30', 1, 30);
    expect(useCart.getState().items).toHaveLength(1);
    expect(useCart.getState().items[0]).toMatchObject({ id: 'orange-50', qty: 2 });
    expect(useCart.getState().buyNow).toEqual({ id: 'lime-30', qty: 1, pack: 30 });
  });

  it('keeps the header badge showing the real cart', () => {
    // The badge reads cartCount(). An express purchase in flight must not make
    // it claim an item the customer never put in the cart.
    const { addItem, startBuyNow } = useCart.getState();
    addItem('orange-50', 2, 1);
    startBuyNow('lime-30', 5, 1);
    expect(useCart.getState().cartCount()).toBe(2);
  });

  it('prices only the line being bought', () => {
    const { addItem, startBuyNow, totalFor, cartTotal } = useCart.getState();
    addItem('orange-50', 3, 1);
    startBuyNow('orange-50', 1, 1);
    const express = totalFor([useCart.getState().buyNow!]);
    expect(express).toBeGreaterThan(0);
    // Three of the same product in the cart must cost more than the one being
    // expressed — i.e. the express total is not the cart total.
    expect(express).toBeLessThan(cartTotal());
  });

  it('replaces rather than accumulates on a second Buy it now', () => {
    // Two express purchases in a row is one item each, not two in a basket.
    const { startBuyNow } = useCart.getState();
    startBuyNow('orange-50', 1, 1);
    startBuyNow('lime-30', 2, 30);
    expect(useCart.getState().buyNow).toEqual({ id: 'lime-30', qty: 2, pack: 30 });
  });

  it('clears independently of the cart', () => {
    const { addItem, startBuyNow, clearBuyNow } = useCart.getState();
    addItem('orange-50', 1, 1);
    startBuyNow('lime-30', 1, 1);
    clearBuyNow();
    expect(useCart.getState().buyNow).toBeNull();
    expect(useCart.getState().items).toHaveLength(1);
  });

  it('survives a reload, so a refresh at checkout does not drop the mode', () => {
    // partialize decides what persists; buyNow has to be in it.
    const src = readFileSync(new URL('./cart.ts', import.meta.url), 'utf8');
    expect(src).toContain('buyNow: state.buyNow');
  });
});

describe('the checkout honours the express line', () => {
  const src = readFileSync(new URL('../app/cart/page.tsx', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('prices, quotes and submits the express line, not the cart', () => {
    // One derived `items` feeds ~15 call sites — pricing, shipping quotes, the
    // order POST, abandoned-cart recovery. Deriving it once is what stops the
    // two modes drifting apart.
    expect(code).toContain('buyNow ? [buyNow] : cartItems');
  });

  it('🔴 MEMOISES it, or the express checkout re-quotes carriers for ever', () => {
    // `[buyNow]` is a fresh array literal on every render, and `items` is a
    // dependency of two effects that both set state — the live-rates quote and
    // the abandoned-cart POST. Unmemoised, express mode ran
    // render → effect → fetch → setState → render → effect → fetch, on a loop:
    // carriers re-quoted roughly once a second and the shipping panel cycled
    // "Getting live shipping rates…" → rates → back again, which is exactly the
    // reported "checkout rates keep flashing rates not available". The normal
    // cart path was unaffected — zustand hands back a stable array — which is
    // why it only ever showed up after "Buy it now".
    expect(code).toMatch(/const items = useMemo\(\(\) => \(buyNow \? \[buyNow\] : cartItems\), \[buyNow, cartItems\]\)/);
  });

  it('never prices the whole cart while in express mode', () => {
    // `const subtotal = cartTotal()` would charge for products the customer is
    // explicitly not buying right now.
    expect(code).not.toContain('const subtotal = cartTotal()');
    expect(code).toContain('const subtotal = totalFor(items)');
  });

  it('does not empty the cart after an express purchase', () => {
    // clearCart() here would delete a basket the customer built and did not
    // just pay for — the worst possible version of this bug.
    expect(code).toContain('if (expressMode) clearBuyNow(); else clearCart();');
  });

  it('ends the express purchase when the customer leaves checkout', () => {
    // Otherwise the next visit to /cart shows the buy-now item instead of the
    // real cart, which looks like the cart was emptied.
    expect(code).toContain('clearBuyNow()');
    expect(code).toMatch(/useEffect\(\(\) => \(\) => \{ useCart\.getState\(\)\.clearBuyNow\(\); \}, \[\]\)/);
  });

  it('tells the customer their cart is safe', () => {
    expect(code).toContain('expressMode &&');
    expect(src).toContain('Your cart is saved and untouched');
  });

  it('🔴 says NOTHING when there is no cart to be worried about', () => {
    // Reported 2026-09-22: "why is there 'Buying this item on its own.
    // Checking out this item only.' in checkout???"
    //
    // The panel exists for one reason — after Buy it now the customer sees a
    // single item at checkout while the header badge still counts their
    // basket, which reads as the cart having lost something. With an EMPTY
    // cart there is no discrepancy: the badge says one and checkout shows one,
    // so the message answered a question nobody could have had.
    //
    // ⚠️ Asserted as the GATE, not as the absence of the old sentence. A
    // wording change would satisfy a string check while leaving the panel
    // rendering for exactly the customers it says nothing to.
    expect(code).toContain('expressMode && cartItems.length > 0 &&');
    // And no branch left inside it that can render without that contrast.
    //
    // 🔑 `code`, not `src` — the comment beside the gate QUOTES the removed
    // sentence, so the raw-source version of this assertion failed against
    // correct code and reported the explanation as the bug. That is the
    // `noComments()` rule this repo has now paid for six times.
    expect(code).not.toContain('Checking out this item only');
  });
});
