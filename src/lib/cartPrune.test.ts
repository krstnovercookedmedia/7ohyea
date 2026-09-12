import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { partitionAvailable, removedNotice } from './cartPrune';
import { useCart } from './cart';
import { PRODUCTS } from './products';

/**
 * A cart line whose product has left the catalogue.
 *
 * 🔴 Reported live 2026-09-12: the header badge read 2, the cart rendered no
 * rows, the subtotal read $0.00 and "Continue to checkout" was enabled. The
 * page NOTICED the retired product — it printed "1 item in your cart is no
 * longer available" — and then kept it, so the only thing standing between the
 * customer and the address form for an empty order was the warning they had
 * just been shown.
 */

const PAGE = readFileSync(join(__dirname, '..', 'app', 'cart', 'page.tsx'), 'utf8');
const STORE = readFileSync(join(__dirname, 'cart.ts'), 'utf8');
/** Comments first: prose describing the old bug must not read as the bug. */
const strip = (s: string) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

const live = PRODUCTS.slice(0, 3);
const gone = 'a-retired-product';
const reset = () => useCart.setState({ items: [], buyNow: null, catalog: PRODUCTS, removedUnavailable: 0 });

describe('partitionAvailable', () => {
  it('keeps what the catalogue can price and removes what it cannot', () => {
    const lines = [{ id: live[0].id }, { id: gone }, { id: live[1].id }];
    const { kept, removed } = partitionAvailable(lines, live);
    expect(kept.map(l => l.id)).toEqual([live[0].id, live[1].id]);
    expect(removed.map(l => l.id)).toEqual([gone]);
  });

  it('preserves order and loses nothing', () => {
    const lines = [{ id: gone }, { id: live[0].id }, { id: 'another-gone' }, { id: live[2].id }];
    const { kept, removed } = partitionAvailable(lines, live);
    expect(kept.map(l => l.id)).toEqual([live[0].id, live[2].id]);
    expect(kept.length + removed.length).toBe(lines.length);
  });

  it('copes with missing input rather than throwing', () => {
    // It runs inside a zustand setter during render-adjacent work; a throw here
    // would take the cart down, which is worse than any stale line.
    expect(partitionAvailable(null, live)).toEqual({ kept: [], removed: [] });
    expect(partitionAvailable([{ id: 'x' }], null).removed).toHaveLength(1);
  });
});

describe('the store drops lines it cannot price', () => {
  beforeEach(reset);

  it('removes a retired product when the live catalogue lands', () => {
    useCart.setState({ items: [{ id: gone, qty: 2, pack: 1 }, { id: live[0].id, qty: 1, pack: 1 }] });
    useCart.getState().setCatalog(live);
    expect(useCart.getState().items.map(i => i.id)).toEqual([live[0].id]);
    expect(useCart.getState().removedUnavailable).toBe(1);
  });

  it('🔴 leaves NOTHING that would price at zero', () => {
    // The reported symptom exactly: every line retired, so the cart shows no
    // rows, a $0.00 total, and a live checkout button.
    useCart.setState({ items: [{ id: gone, qty: 2, pack: 1 }] });
    useCart.getState().setCatalog(live);
    expect(useCart.getState().items).toHaveLength(0);
    expect(useCart.getState().cartCount()).toBe(0);
    expect(useCart.getState().cartTotal()).toBe(0);
  });

  it('prunes the express buy-now line too', () => {
    // It bypasses `items` entirely, so a retired product there is the same
    // fault on the path that skips the cart.
    useCart.setState({ buyNow: { id: gone, qty: 1, pack: 1 } });
    useCart.getState().setCatalog(live);
    expect(useCart.getState().buyNow).toBeNull();
    expect(useCart.getState().removedUnavailable).toBe(1);
  });

  it('leaves a healthy cart completely alone', () => {
    const items = [{ id: live[0].id, qty: 2, pack: 10 }, { id: live[1].id, qty: 1, pack: 1 }];
    useCart.setState({ items });
    useCart.getState().setCatalog(live);
    expect(useCart.getState().items).toEqual(items);
    expect(useCart.getState().removedUnavailable).toBe(0);
  });

  it('🔴 an EMPTY catalogue prunes nothing — that is an outage, not a sold-out shop', () => {
    // The `dbFallback.ts` rule, applied to the cart: "answered with nothing" and
    // "could not be asked" are different facts. Pruning against an empty
    // payload would empty every customer's cart during a Supabase blip, and
    // nothing anywhere would report it.
    const items = [{ id: gone, qty: 1, pack: 1 }];
    useCart.setState({ items, buyNow: { id: gone, qty: 1, pack: 1 } });
    useCart.getState().setCatalog([]);
    expect(useCart.getState().items).toEqual(items);
    expect(useCart.getState().buyNow).not.toBeNull();
    expect(useCart.getState().removedUnavailable).toBe(0);
    // And the catalogue it already had is kept, rather than being replaced with
    // nothing — which would make every product unpriceable.
    expect(useCart.getState().catalog.length).toBeGreaterThan(0);
  });

  it('⚠️ the notice is NOT persisted', () => {
    // It describes one moment. Persisted, it would keep telling someone about a
    // removal that happened days ago, every time they opened the cart.
    const code = strip(STORE);
    const partialize = code.match(/partialize:[^\n]*/)?.[0] ?? '';
    expect(partialize).toContain('items');
    expect(partialize).not.toContain('removedUnavailable');
  });
});

describe('removedNotice', () => {
  it('reads as a deliberate removal, singular and plural', () => {
    expect(removedNotice(1)).toBe('We removed 1 item from your cart — it is no longer available.');
    expect(removedNotice(3)).toContain('We removed 3 items');
    expect(removedNotice(0)).toBe('');
  });
});

describe('the cart page', () => {
  const code = strip(PAGE);

  it('🔴 no longer merely REPORTS an unavailable line', () => {
    // The old derivation filtered the row out of the display and left the line
    // in the cart. Keeping it alongside the fix would put the stale warning
    // back on screen beside the removal notice.
    expect(code).not.toContain('unavailableItems');
    expect(code).not.toContain('no longer available.\n');
  });

  it('explains the removal instead of doing it silently', () => {
    expect(code).toContain('removedUnavailable');
    expect(code).toContain('removedNotice');
  });

  it('shows the notice in the EMPTY state as well', () => {
    // A cart holding only retired products becomes empty, and "Your cart is
    // empty" on its own reads as the site having lost it. Both render sites, or
    // the one case that most needs explaining is the one that says nothing.
    expect(code.match(/<RemovedNotice n=\{removedUnavailable\} \/>/g)?.length ?? 0).toBe(2);
  });
});
