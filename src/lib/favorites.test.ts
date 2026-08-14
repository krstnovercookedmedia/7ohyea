import { describe, it, expect, beforeEach } from 'vitest';
import { useFavorites } from './favorites';
import { PRODUCTS } from './products';

// The store holds product ids that are read back against the live catalogue, so
// the failures worth covering are ordering, idempotence, and ids that no longer
// resolve to a product.

beforeEach(() => { useFavorites.setState({ ids: [] }); });

const ids = () => useFavorites.getState().ids;
const toggle = (id: string) => useFavorites.getState().toggle(id);

describe('favorites store', () => {
  it('adds and removes with the same action', () => {
    toggle('orange-50');
    expect(ids()).toEqual(['orange-50']);
    toggle('orange-50');
    expect(ids()).toEqual([]);
  });

  it('puts the newest save first', () => {
    // The saved page renders in store order, so appending would bury a fresh
    // save under everything older.
    toggle('orange-50');
    toggle('lime-30');
    toggle('spearmint-80');
    expect(ids()).toEqual(['spearmint-80', 'lime-30', 'orange-50']);
  });

  it('never stores a duplicate', () => {
    // Two hearts for one product exist on screen at once — the card in the
    // related-products row and the inline button on the product page.
    toggle('orange-50');
    toggle('orange-50');
    toggle('orange-50');
    expect(ids()).toEqual(['orange-50']);
  });

  it('removes a specific id without disturbing the rest', () => {
    toggle('orange-50');
    toggle('lime-30');
    useFavorites.getState().remove('orange-50');
    expect(ids()).toEqual(['lime-30']);
  });

  it('ignores removing something that was never saved', () => {
    toggle('lime-30');
    useFavorites.getState().remove('nope');
    expect(ids()).toEqual(['lime-30']);
  });

  it('clears everything', () => {
    toggle('orange-50');
    toggle('lime-30');
    useFavorites.getState().clear();
    expect(ids()).toEqual([]);
  });

  it('stores ids that resolve against the catalogue', () => {
    // Guards the store against holding product objects: a saved snapshot of a
    // price or image would go stale silently as the catalogue changes.
    toggle('orange-50');
    const p = PRODUCTS.find(x => x.id === ids()[0]);
    expect(p?.name).toContain('Orange');
  });

  it('survives an id that no longer matches a product', () => {
    // A product can be retired after someone saved it. The page drops the row
    // rather than rendering a gap, so the store must not assume resolvability.
    toggle('discontinued-thing');
    const resolved = ids().map(id => PRODUCTS.find(p => p.id === id)).filter(Boolean);
    expect(ids()).toEqual(['discontinued-thing']);
    expect(resolved).toEqual([]);
  });
});
